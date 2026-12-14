// The web server: the team page, the test phone, and the address WhatsApp sends messages to (/webhook).
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { loadConfig, ROOT } = require('./config.js');
const { openDb } = require('./db.js');
const { createWhatsApp, same } = require('./whatsapp.js');
const { reply } = require('./conversation.js');
const tips = require('./tips.js');

const PUBLIC = path.join(__dirname, '..', 'public');
const FILES = { '/': 'team.html', '/login': 'login.html', '/phone': 'phone.html', '/style.css': 'style.css' };
const MAX_BODY = 256 * 1024;
const SESSION_HOURS = 12;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    const parts = [];
    let size = 0;
    request.on('data', part => {
      size += part.length;
      if (size <= MAX_BODY) return parts.push(part);
      request.pause();
      reject(new HttpError(413, 'Too much data.'));
    });
    request.on('end', () => resolve(Buffer.concat(parts)));
    request.on('error', reject);
  });
}

function parseJson(buffer) {
  try {
    return JSON.parse(buffer.toString('utf8'));
  } catch {
    throw new HttpError(400, 'That was not valid JSON.');
  }
}

function createApp(config, db, whatsapp) {
  // ---- Signing in. Sessions are signed with the password, so changing it signs everyone out. ----
  const sign = text => crypto.createHmac('sha256', 'calabar-food-tips:' + config.password).update(text).digest('hex');
  function newSession() {
    const until = String(Date.now() + SESSION_HOURS * 3600 * 1000);
    return `${until}.${sign(until)}`;
  }
  function signedIn(request) {
    if (!config.password) return true; // only this computer can reach the page then, see config.js
    const cookie = /(?:^|;\s*)session=([^;]+)/.exec(request.headers.cookie || '');
    const [until, mark] = (cookie?.[1] || '').split('.');
    return !!mark && same(mark, sign(until)) && Number(until) > Date.now();
  }
  let wrongTries = [];
  function login(request, response, body) {
    wrongTries = wrongTries.filter(time => time > Date.now() - 10 * 60 * 1000);
    if (wrongTries.length >= 10) throw new HttpError(429, 'Too many wrong tries. Wait 10 minutes.');
    if (!config.password || !same(body.password || '', config.password)) {
      wrongTries.push(Date.now());
      throw new HttpError(401, 'Wrong password.');
    }
    const secure = request.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
    response.setHeader('Set-Cookie', `session=${newSession()}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_HOURS * 3600}${secure}`);
  }

  // ---- Messages from families ----
  // Each message is handled once, even if WhatsApp delivers it twice.
  async function receive({ id, phone, text }) {
    const mark = crypto.createHash('sha256').update(id).digest('hex'); // the id itself can contain the phone number
    const isNew = db.prepare('INSERT OR IGNORE INTO seen_messages (id) VALUES (?)').run(mark).changes > 0;
    if (isNew) await whatsapp.sendText(phone, reply(db, phone, text));
  }

  async function webhook(request, response, url) {
    if (request.method === 'GET') {
      const answer = whatsapp.verify(url.searchParams);
      response.writeHead(answer === null ? 403 : 200, { 'Content-Type': 'text/plain' }).end(answer ?? 'Refused');
      return;
    }
    const raw = await readBody(request);
    if (!whatsapp.isGenuine(raw, request.headers)) throw new HttpError(401, 'Not from WhatsApp.');
    const { messages, failures } = whatsapp.read(parseJson(raw));
    response.writeHead(200).end(); // answer at once, or WhatsApp sends it again
    for (const { id, error } of failures) {
      db.prepare("UPDATE deliveries SET status = 'failed', error = ? WHERE whatsapp_id = ?").run(String(error).slice(0, 200), id);
    }
    for (const message of messages) {
      // Never log the phone number or the message.
      await receive(message).catch(error => console.error('Could not answer a message:', error.message));
    }
  }

  // ---- The team page ----
  function state(example) {
    return {
      mode: config.mode, examplesAllowed: config.examplesAllowed, foods: tips.FOODS, example,
      ...tips.weekView(db, example), ...tips.results(db, example)
    };
  }

  const isTest = config.mode === 'test';
  function testPhone(value) {
    if (!isTest) throw new HttpError(404, 'Not found');
    if (!/^test-phone-[1-9]$/.test(value || '')) throw new HttpError(400, 'Unknown test phone.');
    return value;
  }
  const chat = phone => db.prepare('SELECT from_bot, text FROM test_chat WHERE phone = ? ORDER BY id DESC LIMIT 60').all(phone).reverse();

  const api = {
    'GET /api/state': ({ url }) => state(url.searchParams.get('example') === '1'),

    'POST /api/prices': ({ body }) => {
      tips.savePrices(db, body);
      return state(body.example === true);
    },

    'POST /api/send': async ({ body }) => {
      const example = body.example === true;
      const result = await tips.sendTip(db, whatsapp, config, { example, message: body.message, checked: body.checked });
      return { result, ...state(example) };
    },

    'POST /api/example': () => {
      tips.loadExample(db);
      return state(true);
    },

    'GET /api/chat': ({ url }) => ({ messages: chat(testPhone(url.searchParams.get('phone'))) }),

    'POST /api/chat': async ({ body }) => {
      const phone = testPhone(body.phone);
      const text = typeof body.text === 'string' ? body.text.trim().slice(0, 1000) : '';
      if (!text) throw new HttpError(400, 'Type a message first.');
      db.prepare('INSERT INTO test_chat (phone, from_bot, text) VALUES (?, 0, ?)').run(phone, text);
      await receive({ id: crypto.randomUUID(), phone, text });
      return { messages: chat(phone) };
    }
  };

  async function handle(request, response) {
    const url = new URL(request.url, 'http://localhost');
    const route = `${request.method} ${url.pathname}`;
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('X-Frame-Options', 'DENY');
    response.setHeader('Referrer-Policy', 'no-referrer');
    const json = data => response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }).end(JSON.stringify(data));

    if (route === 'GET /health') return json({ ok: true });
    if (url.pathname === '/webhook' && ['GET', 'POST'].includes(request.method)) return webhook(request, response, url);

    // Without a password, accept only requests addressed to this computer.
    if (!config.password && !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(request.headers.host || '')) {
      throw new HttpError(403, 'Set ADMIN_PASSWORD to open this from another computer.');
    }

    let body = {};
    if (request.method === 'POST') {
      // Other websites cannot send JSON here without permission, which blocks forged requests.
      if (!/^application\/json/.test(request.headers['content-type'] || '')) throw new HttpError(415, 'Send JSON.');
      body = parseJson(await readBody(request));
      if (!body || typeof body !== 'object') throw new HttpError(400, 'Send a JSON object.');
    }
    if (route === 'POST /api/login') {
      login(request, response, body);
      return json({ ok: true });
    }

    const file = request.method === 'GET' && Object.hasOwn(FILES, url.pathname) ? FILES[url.pathname] : null;
    const needsNoLogin = file === 'login.html' || file === 'style.css';
    if (!needsNoLogin && !signedIn(request)) {
      if (file) return response.writeHead(302, { Location: '/login' }).end();
      throw new HttpError(401, 'Please sign in again.');
    }
    if (file === 'phone.html' && !isTest) throw new HttpError(404, 'Not found');
    if (file) {
      const type = file.endsWith('.css') ? 'text/css' : 'text/html';
      return response.writeHead(200, { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-cache' }).end(fs.readFileSync(path.join(PUBLIC, file)));
    }
    if (!Object.hasOwn(api, route)) throw new HttpError(404, 'Not found');
    return json(await api[route]({ url, body }));
  }

  return http.createServer((request, response) => {
    handle(request, response).catch(error => {
      const status = error instanceof tips.UserError ? 400 : error.status || 500;
      if (status === 500) console.error(error);
      if (response.headersSent) return response.end();
      const headers = { 'Content-Type': 'application/json; charset=utf-8' };
      if (status === 413) headers.Connection = 'close';
      response.writeHead(status, headers).end(JSON.stringify({ error: status === 500 ? 'Something went wrong. Please try again.' : error.message }));
    });
  });
}

if (require.main === module) {
  const envFile = path.join(ROOT, '.env');
  if (fs.existsSync(envFile)) process.loadEnvFile(envFile);
  let config;
  try {
    config = loadConfig();
  } catch (error) {
    console.error('Cannot start: ' + error.message);
    process.exit(1);
  }
  const db = openDb(config.dataDir, config.mode);
  createApp(config, db, createWhatsApp(config, db)).listen(config.port, config.host, () => {
    console.log(`Calabar Food Tips is running in ${config.mode.toUpperCase()} mode.`);
    console.log(`Team page:  http://localhost:${config.port}`);
    if (config.mode === 'test') console.log(`Test phone: http://localhost:${config.port}/phone`);
  });
}

module.exports = { createApp };
