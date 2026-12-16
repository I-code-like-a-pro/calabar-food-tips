// The bot's web server.
//   For WhatsApp:  /webhook (Meta only)
//   For the backend, with "Authorization: Bearer <BOT_KEY>":  POST /send, GET /status
//   For people, after signing in:  /link (link the bot's WhatsApp number), /phone (pretend phone, test mode only)
//   For everyone:  /website/ (Cort's website, from the website folder) and /model/ (the trained model, and the code that runs it)
// The stand-in backend adds its own pages and calls through `extra`.
import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { stripTypeScriptTypes } from 'node:module';
import crypto from 'node:crypto';
import QRCode from 'qrcode';
import type { Config } from './config.ts';
import type { Backend } from './backend.ts';
import type { Incoming, TestWhatsApp, WhatsApp } from './whatsapp.ts';
import { reply, TEXT } from './conversation.ts';
import { createSignIn, hasKey } from './signin.ts';
import { HttpError, errorText, readBody, readObject, parseJson, type Body, type Route } from './http.ts';

const PUBLIC = path.join(import.meta.dirname, '..', 'public');
const SITE = path.join(import.meta.dirname, '..', '..', 'website');
const MODEL_DIR = path.join(import.meta.dirname, '..', '..', 'model');
const TYPES: Record<string, string> = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.ts': 'text/javascript', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2' };

// Page scripts are written in TypeScript. Browsers run JavaScript, so the types are stripped as the file is sent.
function contents(file: string): string | Buffer {
  return file.endsWith('.ts') ? stripTypeScriptTypes(fs.readFileSync(file, 'utf8')) : fs.readFileSync(file);
}
// The website is plain files. Only simple file names are served, so nothing outside the folder can be reached.
function siteFile(pathname: string): string | null {
  // The trained model and the code that runs it, which the tip page loads.
  const model = /^\/model\/(model\.json|rules\.ts|predict\.ts)$/.exec(pathname);
  if (model) return path.join(MODEL_DIR, model[1]);
  const name = /^\/website\/([a-z0-9-]+\.(?:html|css|js|svg|woff2))?$/.exec(pathname);
  if (!name) return null;
  const file = path.join(SITE, name[1] || 'index.html');
  return fs.existsSync(file) ? file : null;
}

// Pages and calls added by the stand-in backend. files: address -> full path of the file.
export interface Extra {
  files: Record<string, string>;
  api: Record<string, Route>;
  // Calls for another program, checked with a key instead of a password.
  keyApi?: { key: string; routes: Record<string, Route> };
  // Calls anyone may make, without signing in, such as the website's form. Limited to 10 an hour per computer.
  publicApi?: Record<string, Route>;
  // Tells the server how to spot a problem the team can fix (answered with 400, not 500).
  isUserError?: (error: unknown) => boolean;
}

export function createApp(config: Config, whatsapp: WhatsApp, backend: Backend, extra?: Extra): http.Server {
  const { signedIn, login } = createSignIn(config.password);
  const publicCalls = new Map<string, number[]>();
  function allowPublicCall(request: IncomingMessage) {
    // Behind a proxy every visitor arrives from the proxy, so use the address it adds last.
    const forwarded = config.trustProxy ? String(request.headers['x-forwarded-for'] || '').split(',').pop()!.trim() : '';
    const who = forwarded || request.socket.remoteAddress || '?', hour = Date.now() - 60 * 60 * 1000;
    const recent = (publicCalls.get(who) || []).filter(at => at > hour);
    if (recent.length >= 10) throw new HttpError(429, 'Too many tries. Please wait an hour.');
    publicCalls.set(who, [...recent, Date.now()]);
    if (publicCalls.size > 10000) publicCalls.delete(publicCalls.keys().next().value!);
  }
  const isTest = config.mode === 'test';

  // ---- Messages from families ----
  // Each message is answered once, even if WhatsApp delivers it twice. Only a hash of its id is kept.
  const seenIds = new Set<string>();
  async function receive({ id, phone, text }: Incoming) {
    const mark = crypto.createHash('sha256').update(id).digest('hex');
    if (seenIds.has(mark)) return;
    seenIds.add(mark);
    if (seenIds.size > 10000) seenIds.delete(seenIds.values().next().value!);
    let answer: string;
    try {
      answer = await reply(backend, phone, text);
    } catch (error) {
      console.error('The backend could not help with a message:', errorText(error)); // never log the number or the message
      answer = TEXT.sorry;
    }
    await whatsapp.sendText(phone, answer);
  }
  whatsapp.listen?.(receive); // Baileys brings messages in by itself. Meta sends them to /webhook.

  async function webhook(request: IncomingMessage, response: ServerResponse, url: URL) {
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
      await backend.failed(id, error).catch(problem => console.error('Could not tell the backend about a failed message:', errorText(problem)));
    }
    for (const message of messages) {
      await receive(message).catch(error => console.error('Could not answer a message:', errorText(error)));
    }
  }

  // ---- Calls from the backend ----
  const botApi: Record<string, Route> = {
    // Sends one message. lastWroteAt = when the family last wrote; Meta needs it to choose text or template.
    'POST /send': async ({ body }) => {
      const { to, text, lastWroteAt } = body;
      if (typeof to !== 'string' || !to.trim() || to.length > 200) throw new HttpError(400, 'Give "to": the family\'s WhatsApp address.');
      if (typeof text !== 'string' || !text.trim() || text.length > 4096) throw new HttpError(400, 'Give "text": up to 4096 letters.');
      if (lastWroteAt !== undefined && (typeof lastWroteAt !== 'string' || Number.isNaN(Date.parse(lastWroteAt)))) throw new HttpError(400, '"lastWroteAt" must be a date, like 2026-12-16T10:00:00Z.');
      try {
        return { id: (await whatsapp.sendTip(to, text, lastWroteAt || new Date(0).toISOString())) || null };
      } catch (error) {
        throw new HttpError(502, errorText(error));
      }
    },
    'GET /status': () => {
      const { provider, state, number } = whatsapp.status();
      return { provider, state, number };
    }
  };

  // ---- Pages for people ----
  const files: Record<string, string> = {
    '/login': path.join(PUBLIC, 'login.html'),
    '/login.js': path.join(PUBLIC, 'login.ts'),
    '/style.css': path.join(PUBLIC, 'style.css'),
    '/link': path.join(PUBLIC, 'link.html'),
    '/link.js': path.join(PUBLIC, 'link.ts'),
    ...(isTest ? { '/phone': path.join(PUBLIC, 'phone.html'), '/phone.js': path.join(PUBLIC, 'phone.ts') } : {}),
    ...extra?.files
  };
  const test = isTest ? whatsapp as TestWhatsApp : null;
  function testPhone(value: unknown): string {
    if (!test) throw new HttpError(404, 'Not found');
    if (typeof value !== 'string' || !/^test-phone-[1-9]$/.test(value)) throw new HttpError(400, 'Unknown test phone.');
    return value;
  }

  const api: Record<string, Route> = {
    // Is the bot linked to WhatsApp? Gives the QR code to scan when it is not.
    'GET /api/whatsapp': async () => {
      const { provider, state, qr, number } = whatsapp.status();
      return { provider, state, number, qrSvg: qr ? await QRCode.toString(qr, { type: 'svg', margin: 1 }) : null };
    },
    'GET /api/chat': ({ url }) => ({ messages: test!.chat(testPhone(url.searchParams.get('phone'))) }),
    'POST /api/chat': async ({ body }) => {
      const phone = testPhone(body.phone);
      const text = typeof body.text === 'string' ? body.text.trim().slice(0, 1000) : '';
      if (!text) throw new HttpError(400, 'Type a message first.');
      test!.heard(phone, text);
      await receive({ id: crypto.randomUUID(), phone, text });
      return { messages: test!.chat(phone) };
    },
    ...extra?.api
  };

  async function handle(request: IncomingMessage, response: ServerResponse) {
    const url = new URL(request.url || '/', 'http://localhost');
    const method = request.method || 'GET';
    const route = `${method} ${url.pathname}`;
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('X-Frame-Options', 'DENY');
    response.setHeader('Referrer-Policy', 'no-referrer');
    const json = (data: unknown) => response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }).end(JSON.stringify(data));
    const body = async (): Promise<Body> => {
      if (method !== 'POST') return {};
      // Other websites cannot send JSON here without permission, which blocks forged requests.
      if (!/^application\/json/.test(request.headers['content-type'] || '')) throw new HttpError(415, 'Send JSON.');
      return readObject(await readBody(request));
    };

    if (route === 'GET /health') return json({ ok: true });
    if (url.pathname === '/webhook' && ['GET', 'POST'].includes(method)) return webhook(request, response, url);

    // Program-to-program calls, with a key.
    for (const [key, routes] of [[config.botKey, botApi], [extra?.keyApi?.key || '', extra?.keyApi?.routes || {}]] as const) {
      if (!Object.hasOwn(routes, route)) continue;
      if (!key) throw new HttpError(404, 'Not found'); // switched off until a key is set
      if (!hasKey(request, key)) throw new HttpError(401, 'Wrong or missing key.');
      return json(await routes[route]({ url, body: await body() }));
    }

    // Without a password, accept only requests addressed to this computer.
    if (!config.password && !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(request.headers.host || '')) {
      throw new HttpError(403, 'Set ADMIN_PASSWORD to open this from another computer.');
    }
    // The website and the trained model: open to everyone.
    if (url.pathname === '/website') return response.writeHead(301, { Location: '/website/' }).end();
    const site = method === 'GET' ? siteFile(url.pathname) : null;
    if (site) {
      response.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
      return response.writeHead(200, { 'Content-Type': TYPES[path.extname(site)] + '; charset=utf-8', 'Cache-Control': 'no-cache' }).end(contents(site));
    }
    // The website on its own address (WEBSITE_ORIGIN) may call the public calls, such as the Book a demo form. No other site may.
    const publicRoute = extra?.publicApi && Object.hasOwn(extra.publicApi, `POST ${url.pathname}`);
    const fromWebsite = !!config.websiteOrigin && request.headers.origin === config.websiteOrigin;
    if (publicRoute) {
      response.setHeader('Vary', 'Origin');
      if (fromWebsite) response.setHeader('Access-Control-Allow-Origin', config.websiteOrigin);
      if (method === 'OPTIONS') {
        if (!fromWebsite) throw new HttpError(403, 'Not allowed from this website.');
        return response.writeHead(204, { 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' }).end();
      }
    }
    if (extra?.publicApi && Object.hasOwn(extra.publicApi, route)) {
      allowPublicCall(request);
      const sent = await body();
      return json(await extra.publicApi[route]({ url, body: sent }));
    }

    const data = await body();
    if (route === 'POST /api/login') {
      login(request, response, data);
      return json({ ok: true });
    }

    const page = url.pathname === '/' && !files['/'] ? '/link' : url.pathname;
    const file = method === 'GET' && Object.hasOwn(files, page) ? files[page] : null;
    const needsNoLogin = page === '/login' || page === '/login.js' || page === '/style.css';
    if (!needsNoLogin && !signedIn(request)) {
      if (file) return response.writeHead(302, { Location: '/login' }).end();
      throw new HttpError(401, 'Please sign in again.');
    }
    if (file) {
      return response.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] + '; charset=utf-8', 'Cache-Control': 'no-cache' }).end(contents(file));
    }
    if (!Object.hasOwn(api, route)) throw new HttpError(404, 'Not found');
    return json(await api[route]({ url, body: data }));
  }

  return http.createServer((request, response) => {
    handle(request, response).catch((error: unknown) => {
      const status = extra?.isUserError?.(error) ? 400 : error instanceof HttpError ? error.status : 500;
      if (status === 500) console.error(error);
      if (response.headersSent) return response.end();
      const headers: Record<string, string> = { 'Content-Type': 'application/json; charset=utf-8' };
      if (status === 413) headers.Connection = 'close';
      const message = status === 500 || !(error instanceof Error) ? 'Something went wrong. Please try again.' : error.message;
      response.writeHead(status, headers).end(JSON.stringify({ error: message }));
    });
  });
}
