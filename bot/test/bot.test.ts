// The bot on its own, with a pretend backend. Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import type { AddressInfo } from 'node:net';
import { loadConfig, type Config } from '../src/config.ts';
import { createHttpBackend, type Answer, type Backend } from '../src/backend.ts';
import { reply, readCommand, TEXT } from '../src/conversation.ts';
import { createMeta, createTest, type WhatsApp } from '../src/whatsapp.ts';
import { createBaileys, readMessage, type BaileysLib } from '../src/baileys.ts';
import { createApp } from '../src/server.ts';

const KEYS = { token: 't', phoneNumberId: '111', appSecret: 'secret', verifyToken: 'word', templateName: 'weekly_tip', templateLang: 'en', apiVersion: 'v26.0' };
const BOT_KEY = 'bot-key-at-least-20-characters';
const config = (changes: Partial<Config> = {}): Config => ({ ...loadConfig({}), ...changes });
const TEST = config();
const LIVE = config({ mode: 'live', password: 'long enough', examplesAllowed: false, whatsapp: KEYS, botKey: BOT_KEY });
const pause = (ms = 30) => new Promise(done => setTimeout(done, ms));

// A pretend backend that remembers families in memory, as the contract says.
function fakeBackend(tip: string | null = 'TIP TEXT') {
  const families = new Map<string, { saw: boolean; helped: boolean | null }>();
  const calls: string[] = [];
  const backend: Backend = {
    async seen(address) { calls.push('seen'); return { joined: families.has(address) }; },
    async join(address) { if (families.has(address)) return 'already'; families.set(address, { saw: false, helped: null }); return 'joined'; },
    async stop(address) { return families.delete(address) ? 'stopped' : 'not-joined'; },
    async latestTip(address) { const f = families.get(address); if (f && tip) f.saw = true; return tip; },
    async answer(address, answer: Answer) {
      const f = families.get(address);
      if (!f?.saw) return 'nothing-to-answer';
      if (answer === 'yes' || answer === 'no') { f.helped = answer === 'yes'; return 'saved'; }
      return f.helped ? 'saved' : 'yes-first';
    },
    async failed(id, error) { calls.push(`failed ${id} ${error}`); }
  };
  return { backend, families, calls };
}

test('reads short replies, and does not guess at sentences', () => {
  const cases: Record<string, string> = { 'YES': 'yes', 'Yes!': 'yes', 'yes o': 'yes', ' no. ': 'no', 'JOIN': 'join', 'Stop': 'stop', 'please stop': 'stop', 'TIP?': 'tip', '1': '1', '': 'other', '👍': 'other',
    'no tip for this week please': 'other', 'no be small thing': 'other', 'I will not stop telling people about this': 'other' };
  for (const [text, command] of Object.entries(cases)) assert.equal(readCommand(text), command, text);
});

test('a family joins, reads the tip, answers and leaves', async () => {
  const { backend, families } = fakeBackend();
  const say = (text: string | null) => reply(backend, '234800', text);
  assert.equal(await say('Hi'), TEXT.welcome);
  assert.equal(await say('YES'), TEXT.welcome, 'nobody is added without JOIN');
  assert.equal(await say('STOP'), TEXT.notJoined);
  assert.equal(families.size, 0, 'nothing is saved for people who have not joined');
  assert.equal(await say('join'), TEXT.joined);
  assert.equal(await say('join'), TEXT.already);
  assert.equal(await say('YES'), TEXT.nothingToAnswer);
  assert.equal(await say('TIP'), 'TIP TEXT');
  assert.equal(await say('1'), TEXT.help, '1 means nothing before YES');
  assert.equal(await say('YES'), TEXT.helped);
  assert.equal(await say('1'), TEXT.saved);
  assert.equal(await say('NO'), TEXT.notHelped);
  assert.equal(await say(null), TEXT.textOnly);
  assert.equal(await say('what is this'), TEXT.help);
  assert.equal(await say('STOP'), TEXT.stopped);
  assert.equal(families.size, 0);
  assert.equal(await reply(fakeBackend(null).backend, 'x', 'TIP'), TEXT.welcome);
  const noTip = fakeBackend(null);
  await reply(noTip.backend, 'x', 'JOIN');
  assert.equal(await reply(noTip.backend, 'x', 'TIP'), TEXT.noTip);
});

test('the bot talks to the real backend with the right calls, and refuses odd answers', async () => {
  const calls: { url: string; body: unknown; auth: string }[] = [];
  let answers: Record<string, unknown> = {
    seen: { joined: true }, join: { result: 'joined' }, stop: { result: 'stopped' }, 'latest-tip': { message: 'Tip' }, answer: { result: 'saved' }, failed: { ok: true }
  };
  const backend = createHttpBackend('https://backend.example/', 'backend-key', async (url, options) => {
    calls.push({ url, body: JSON.parse(options.body), auth: options.headers.Authorization });
    return { ok: true, status: 200, json: async () => answers[url.split('/bot/')[1]] };
  });
  assert.deepEqual(await backend.seen('a1'), { joined: true });
  assert.equal(await backend.join('a1'), 'joined');
  assert.equal(await backend.stop('a1'), 'stopped');
  assert.equal(await backend.latestTip('a1'), 'Tip');
  assert.equal(await backend.answer('a1', 'changed'), 'saved');
  await backend.failed('m1', 'Not on WhatsApp');
  assert.deepEqual(calls.map(c => c.url), ['seen', 'join', 'stop', 'latest-tip', 'answer', 'failed'].map(name => `https://backend.example/bot/${name}`));
  assert.deepEqual(calls[4].body, { address: 'a1', answer: 'changed' });
  assert.deepEqual(calls[5].body, { messageId: 'm1', error: 'Not on WhatsApp' });
  assert.ok(calls.every(c => c.auth === 'Bearer backend-key'));

  answers = { join: { result: 'maybe' }, seen: {}, 'latest-tip': { message: 5 } };
  await assert.rejects(backend.join('a1'), /unexpected result/);
  await assert.rejects(backend.seen('a1'), /no "joined"/);
  await assert.rejects(backend.latestTip('a1'), /no "message"/);
  const down = createHttpBackend('https://backend.example', 'k', async () => ({ ok: false, status: 500, json: async () => ({}) }));
  await assert.rejects(down.seen('a1'), /refused \/bot\/seen: status 500/);
});

test('settings: live mode needs a password, Meta needs its keys, a real backend needs its keys', () => {
  assert.equal(loadConfig({}).host, '127.0.0.1');
  assert.equal(loadConfig({}).provider, 'baileys');
  assert.throws(() => loadConfig({ MODE: 'live' }), /ADMIN_PASSWORD/, 'Baileys needs no keys, but still a password');
  assert.throws(() => loadConfig({ WHATSAPP_PROVIDER: 'twilio' }), /baileys" or "meta/);
  assert.throws(() => loadConfig({ MODE: 'live', WHATSAPP_PROVIDER: 'meta', ADMIN_PASSWORD: 'long enough' }), /WHATSAPP_TOKEN/);
  const keys = { MODE: 'live', WHATSAPP_PROVIDER: 'meta', WHATSAPP_TOKEN: 'a', WHATSAPP_PHONE_NUMBER_ID: 'b', WHATSAPP_APP_SECRET: 'c', WHATSAPP_VERIFY_TOKEN: 'd' };
  assert.throws(() => loadConfig({ ...keys, ADMIN_PASSWORD: 'short' }), /at least 10/);
  assert.equal(loadConfig({ ...keys, ADMIN_PASSWORD: 'long enough' }).examplesAllowed, false);

  const live = { MODE: 'live', ADMIN_PASSWORD: 'long enough' };
  assert.throws(() => loadConfig({ ...live, BACKEND_URL: 'not a url' }), /not a web address/);
  assert.throws(() => loadConfig({ ...live, BACKEND_URL: 'http://backend.example' }), /https/);
  assert.throws(() => loadConfig({ ...live, BACKEND_URL: 'https://backend.example' }), /BACKEND_KEY/);
  assert.throws(() => loadConfig({ ...live, BACKEND_URL: 'https://backend.example', BACKEND_KEY: 'x'.repeat(20) }), /BOT_KEY/);
  assert.throws(() => loadConfig({ ...live, BACKEND_URL: 'https://backend.example', BACKEND_KEY: 'short', BOT_KEY: 'x'.repeat(20) }), /BACKEND_KEY must be at least 20/);
  assert.equal(loadConfig({ ...live, BACKEND_URL: 'http://localhost:4000', BACKEND_KEY: 'x'.repeat(20), BOT_KEY: 'y'.repeat(20) }).backendUrl, 'http://localhost:4000');
});

test('the Meta slot sends the right request', async () => {
  const calls: { url: string; body: any; auth: string }[] = [];
  const meta = createMeta(KEYS, async (url, options) => { calls.push({ url, body: JSON.parse(options.body), auth: options.headers.Authorization }); return { ok: true, status: 200, json: async () => ({ messages: [{ id: 'm1' }] }) }; });
  assert.equal(await meta.sendText('234800', 'Hello'), 'm1');
  assert.equal(calls[0].url, 'https://graph.facebook.com/v26.0/111/messages');
  assert.equal(calls[0].auth, 'Bearer t');
  assert.deepEqual(calls[0].body, { messaging_product: 'whatsapp', recipient_type: 'individual', to: '234800', type: 'text', text: { body: 'Hello' } });
  const tip = '*Food tip*\nOne.\n*Two.*\nDid this help? Reply YES or NO.';
  await meta.sendTip('234800', tip, new Date().toISOString());
  assert.equal(calls[1].body.type, 'text');
  await meta.sendTip('234800', tip, '2026-01-01T00:00:00Z');
  assert.equal(calls[2].body.template.name, 'weekly_tip');
  assert.equal(calls[2].body.template.components[0].parameters[0].text, 'Food tip - One. - Two.');
  const refused = createMeta(KEYS, async () => ({ ok: false, status: 401, json: async () => ({ error: { message: 'Bad token' } }) }));
  await assert.rejects(refused.sendText('1', 'x'), /Bad token/);
});

async function withServer(settings: Config, whatsapp: WhatsApp, backend: Backend, work: (base: string) => Promise<void>) {
  const server = createApp(settings, whatsapp, backend);
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
  try { await work(`http://127.0.0.1:${(server.address() as AddressInfo).port}`); } finally { server.closeAllConnections(); server.close(); }
}
const post = (url: string, data: unknown, headers: Record<string, string> = {}) =>
  fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: typeof data === 'string' ? data : JSON.stringify(data) });
async function signIn(base: string) {
  const answer = await post(`${base}/api/login`, { password: 'long enough' });
  return { Cookie: (answer.headers.get('set-cookie') || '').split(';')[0] };
}

test('the webhook answers real WhatsApp messages once, refuses fakes, and reports failures to the backend', async () => {
  const { backend, calls } = fakeBackend(), sent: any[] = [];
  const meta = createMeta(KEYS, async (_url, options) => { sent.push(JSON.parse(options.body)); return { ok: true, status: 200, json: async () => ({ messages: [{ id: 'm' }] }) }; });
  await withServer({ ...LIVE, provider: 'meta' }, meta, backend, async base => {
    const ask = (word: string) => fetch(`${base}/webhook?hub.mode=subscribe&hub.verify_token=${word}&hub.challenge=42`);
    assert.equal(await (await ask('word')).text(), '42');
    assert.equal((await ask('wrong')).status, 403);

    const body = (number: string) => JSON.stringify({ entry: [{ changes: [{ value: { metadata: { phone_number_id: number }, messages: [{ id: 'wamid.1', from: '234800', type: 'text', text: { body: 'JOIN' } }] } }] }] });
    const signed = (text: string) => ({ 'X-Hub-Signature-256': 'sha256=' + crypto.createHmac('sha256', 'secret').update(text).digest('hex') });
    assert.equal((await post(`${base}/webhook`, body('111'))).status, 401);
    assert.equal((await post(`${base}/webhook`, body('111'), signed('something else'))).status, 401);
    for (let i = 0; i < 2; i++) assert.equal((await post(`${base}/webhook`, body('111'), signed(body('111')))).status, 200);
    assert.equal((await post(`${base}/webhook`, body('222'), signed(body('222')))).status, 200);
    await pause(50);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].text.body, TEXT.joined);

    const status = JSON.stringify({ entry: [{ changes: [{ value: { metadata: { phone_number_id: '111' }, statuses: [{ id: 'out.1', status: 'failed', errors: [{ title: 'Not on WhatsApp' }] }] } }] }] });
    await post(`${base}/webhook`, status, signed(status));
    await pause(50);
    assert.ok(calls.includes('failed out.1 Not on WhatsApp'));
  });
});

test('if the backend is down, the family gets a polite answer', async () => {
  const whatsapp = createTest();
  const broken: Backend = { ...fakeBackend().backend, seen: async () => { throw new Error('backend down'); } };
  await withServer(TEST, whatsapp, broken, async base => {
    await post(`${base}/api/chat`, { phone: 'test-phone-1', text: 'JOIN' });
    assert.equal(whatsapp.chat('test-phone-1').at(-1)?.text, TEXT.sorry);
  });
});

test('the backend sends through the bot with BOT_KEY, and nobody else can', async () => {
  const sent: string[][] = [];
  const whatsapp: WhatsApp = { ...createTest(), sendTip: async (to, text, lastWroteAt) => { sent.push([to, text, lastWroteAt]); return 'w1'; } };
  await withServer(LIVE, whatsapp, fakeBackend().backend, async base => {
    const key = { Authorization: `Bearer ${BOT_KEY}` };
    assert.equal((await post(`${base}/send`, { to: '234800', text: 'Tip' })).status, 401);
    assert.equal((await post(`${base}/send`, { to: '234800', text: 'Tip' }, { Authorization: 'Bearer wrong' })).status, 401);
    assert.equal((await post(`${base}/send`, { to: '', text: 'Tip' }, key)).status, 400);
    assert.equal((await post(`${base}/send`, { to: '234800', text: 'Tip', lastWroteAt: 'yesterday' }, key)).status, 400);
    assert.deepEqual(await (await post(`${base}/send`, { to: '234800', text: 'Tip', lastWroteAt: '2026-12-16T10:00:00Z' }, key)).json(), { id: 'w1' });
    assert.deepEqual(sent, [['234800', 'Tip', '2026-12-16T10:00:00Z']]);
    assert.deepEqual(await (await fetch(`${base}/status`, { headers: key })).json(), { provider: 'test', state: 'test', number: null });
  });
  await withServer({ ...LIVE, botKey: '' }, whatsapp, fakeBackend().backend, async base => {
    assert.equal((await post(`${base}/send`, { to: '234800', text: 'Tip' }, { Authorization: 'Bearer ' })).status, 404, 'switched off without BOT_KEY');
  });
  const failing: WhatsApp = { ...createTest(), sendTip: async () => { throw new Error('WhatsApp is not linked yet.'); } };
  await withServer(LIVE, failing, fakeBackend().backend, async base => {
    const answer = await post(`${base}/send`, { to: '234800', text: 'Tip' }, { Authorization: `Bearer ${BOT_KEY}` });
    assert.equal(answer.status, 502);
    assert.match((await answer.json() as { error: string }).error, /not linked/);
  });
});

test('Baileys: reads messages from people, and ignores groups, its own messages and reactions', () => {
  const same = (content: any) => content;
  const message = (key: object, content: object | null) => ({ key: { id: 'A1', remoteJid: '234800@s.whatsapp.net', fromMe: false, ...key }, message: content }) as any;
  assert.deepEqual(readMessage(message({}, { conversation: 'JOIN' }), same), { id: 'A1', phone: '234800@s.whatsapp.net', text: 'JOIN' });
  assert.deepEqual(readMessage(message({ remoteJid: '99@lid' }, { extendedTextMessage: { text: 'yes' } }), same), { id: 'A1', phone: '99@lid', text: 'yes' });
  assert.deepEqual(readMessage(message({}, { imageMessage: {} }), same), { id: 'A1', phone: '234800@s.whatsapp.net', text: null });
  assert.equal(readMessage(message({ fromMe: true }, { conversation: 'JOIN' }), same), null);
  assert.equal(readMessage(message({ remoteJid: '1203@g.us' }, { conversation: 'JOIN' }), same), null);
  assert.equal(readMessage(message({ remoteJid: 'status@broadcast' }, { conversation: 'JOIN' }), same), null);
  assert.equal(readMessage(message({}, { reactionMessage: { text: '👍' } }), same), null);
  assert.equal(readMessage(message({}, null), same), null);
});

// A pretend Baileys, so the tests never touch real WhatsApp.
function fakeBaileys() {
  const sent: { to: string; content: unknown }[] = [];
  const sockets: EventEmitter[] = [];
  const lib = {
    default: () => {
      const ev = new EventEmitter();
      sockets.push(ev);
      return { ev, user: { id: '2348099999999:5@s.whatsapp.net' }, end() {}, sendMessage: async (to: string, content: unknown) => { sent.push({ to, content }); return { key: { id: 'out-' + sent.length } }; } };
    },
    useMultiFileAuthState: async () => ({ state: {}, saveCreds: async () => {} }),
    DisconnectReason: { loggedOut: 401, restartRequired: 515 },
    normalizeMessageContent: (content: unknown) => content
  };
  return { lib: lib as unknown as BaileysLib, sent, sockets, last: () => sockets[sockets.length - 1] };
}

test('Baileys: shows a QR code, answers families once, sends for the backend, and reconnects', async () => {
  const fake = fakeBaileys();
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'food-tips-login-'));
  const whatsapp = createBaileys(folder, async () => fake.lib, 0);
  await withServer({ ...LIVE, provider: 'baileys' }, whatsapp, fakeBackend().backend, async base => {
    await whatsapp.start!();
    const headers = await signIn(base);
    const link = async () => (await fetch(`${base}/api/whatsapp`, { headers })).json() as Promise<{ state: string; qrSvg: string | null; number: string | null }>;
    assert.equal((await fetch(`${base}/api/whatsapp`)).status, 401, 'the QR code is only for the team');
    assert.equal((await fetch(`${base}/`, { headers, redirect: 'manual' })).status, 200, 'the bot shows its link page');

    fake.last().emit('connection.update', { qr: 'qr-text' });
    const scan = await link();
    assert.equal(scan.state, 'scan');
    assert.match(scan.qrSvg || '', /^<svg/);
    await assert.rejects(whatsapp.sendText('1@s.whatsapp.net', 'hi'), /not linked yet/);

    fake.last().emit('connection.update', { connection: 'open' });
    assert.deepEqual(await link(), { provider: 'baileys', state: 'connected', number: '2348099999999', qrSvg: null });

    const join = { type: 'notify', messages: [{ key: { id: 'A1', remoteJid: '77@lid', fromMe: false }, message: { conversation: 'JOIN' } }] };
    fake.last().emit('messages.upsert', join);
    fake.last().emit('messages.upsert', join);
    fake.last().emit('messages.upsert', { ...join, type: 'append' });
    await pause();
    assert.deepEqual(fake.sent, [{ to: '77@lid', content: { text: TEXT.joined } }], 'answered once, and old history is ignored');

    const sendForBackend = await post(`${base}/send`, { to: '77@lid', text: 'Weekly tip' }, { Authorization: `Bearer ${BOT_KEY}` });
    assert.deepEqual(await sendForBackend.json(), { id: 'out-2' });

    fake.last().emit('connection.update', { connection: 'close', lastDisconnect: { error: { output: { statusCode: 515 } } } });
    await pause();
    assert.equal(fake.sockets.length, 2, 'it connects again after the QR code is scanned');

    fake.last().emit('connection.update', { connection: 'close', lastDisconnect: { error: { output: { statusCode: 401 } } } });
    assert.equal(fs.existsSync(folder), false, 'unlinked from the phone: the old login is deleted');
    await whatsapp.stop!();
  });
});

test('the bot pages need the password', async () => {
  await withServer(LIVE, createTest(), fakeBackend().backend, async base => {
    assert.equal((await fetch(`${base}/link`, { redirect: 'manual' })).headers.get('location'), '/login');
    assert.equal((await fetch(`${base}/api/whatsapp`)).status, 401);
    assert.equal((await fetch(`${base}/api/whatsapp`, { headers: { Cookie: 'session=9999999999999.abc' } })).status, 401);
    const headers = await signIn(base);
    assert.equal((await fetch(`${base}/link`, { headers })).status, 200);
    assert.equal((await fetch(`${base}/phone`, { headers })).status, 404, 'no test phone in live mode');
    assert.equal((await post(`${base}/api/chat`, { phone: 'test-phone-1', text: 'JOIN' }, headers)).status, 404);
    for (let i = 0; i < 10; i++) assert.equal((await post(`${base}/api/login`, { password: 'guess' })).status, 401);
    assert.equal((await post(`${base}/api/login`, { password: 'long enough' })).status, 429);
  });
});

test('odd requests get a clear answer and do not stop the bot', async () => {
  await withServer(TEST, createTest(), fakeBackend().backend, async base => {
    assert.equal((await post(`${base}/api/chat`, '{broken')).status, 400);
    assert.equal((await post(`${base}/api/chat`, 'null')).status, 400);
    assert.equal((await post(`${base}/api/chat`, '[]')).status, 400);
    assert.equal((await post(`${base}/api/chat`, 'x'.repeat(300000))).status, 413);
    assert.equal((await fetch(`${base}/api/chat`, { method: 'POST', body: '{}', headers: { 'Content-Type': 'text/plain' } })).status, 415);
    assert.equal((await fetch(`${base}/../.env`)).status, 404);
    assert.equal((await fetch(`${base}/constructor`)).status, 404);
    assert.equal((await post(`${base}/webhook`, {})).status, 401);
    assert.equal((await post(`${base}/send`, {})).status, 404, 'no BOT_KEY in test mode');
    assert.equal((await post(`${base}/api/chat`, { phone: '2348001234567', text: 'JOIN' })).status, 400);
    const chat = await (await post(`${base}/api/chat`, { phone: 'test-phone-1', text: '<script>' })).json() as { messages: unknown[] };
    assert.equal(chat.messages.length, 2);
    assert.deepEqual(await (await fetch(`${base}/api/whatsapp`)).json(), { provider: 'test', state: 'test', number: null, qrSvg: null });
    assert.deepEqual(await (await fetch(`${base}/health`)).json(), { ok: true });
  });
});
