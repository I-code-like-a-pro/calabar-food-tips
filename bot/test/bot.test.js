// Run: npm test
const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { loadConfig } = require('../src/config.js');
const { openDb } = require('../src/db.js');
const { reply, readCommand, TEXT } = require('../src/conversation.js');
const { createMeta, createTest } = require('../src/whatsapp.js');
const { createApp } = require('../src/server.js');
const tips = require('../src/tips.js');

const NOW = new Date('2026-12-16T10:00:00Z'); // a Wednesday
const TEST = { mode: 'test', examplesAllowed: true };
const KEYS = { token: 't', phoneNumberId: '111', appSecret: 'secret', verifyToken: 'word', templateName: 'weekly_tip', templateLang: 'en', apiVersion: 'v26.0' };
const both = (food, a, b, kg = 1) => [{ slot: 0, food, price: a, kg }, { slot: 1, food, price: b, kg }];
const input = (prices, example = false) => ({ example, markets: ['Watt Market', 'Marian Market'], prices });
const SWAP = input([...both('Rice', 9800, 10000, 4), ...both('Garri', 3800, 3880, 4)]);

function setUp(prices = SWAP) {
  const db = openDb(':memory:');
  if (prices) tips.savePrices(db, prices, NOW);
  return db;
}
const send = (db, whatsapp = createTest(db), config = TEST, extra = {}) =>
  tips.sendTip(db, whatsapp, config, { example: false, checked: true, message: tips.weekView(db, false, NOW).tip?.message, ...extra }, NOW);

test('reads short replies, and does not guess at sentences', () => {
  const cases = { 'YES': 'yes', 'Yes!': 'yes', 'yes o': 'yes', ' no. ': 'no', 'JOIN': 'join', 'Stop': 'stop', 'please stop': 'stop', 'TIP?': 'tip', '1': '1', '': 'other', '👍': 'other',
    'no tip for this week please': 'other', 'no be small thing': 'other', 'I will not stop telling people about this': 'other' };
  for (const [text, command] of Object.entries(cases)) assert.equal(readCommand(text), command, text);
});

test('a family joins, gets the tip, answers and leaves', async () => {
  const db = setUp();
  const say = text => reply(db, '234800', text, NOW);
  assert.equal(say('Hi'), TEXT.welcome);
  assert.equal(say('YES'), TEXT.welcome, 'nobody is added without JOIN');
  assert.equal(say('STOP'), TEXT.notJoined);
  assert.equal(say('join'), TEXT.joined);
  assert.equal(say('join'), TEXT.already);
  assert.equal(say('TIP'), TEXT.noTip, 'an unsent tip is not shown');
  assert.equal(say('YES'), TEXT.nothingToAnswer);
  assert.deepEqual(await send(db), { sent: 1, failed: 0, problem: null });
  assert.match(say('TIP'), /Swap 1 kg of rice for garri and save about ₦1,500/);
  assert.equal(say('1'), TEXT.help, '1 means nothing before YES');
  assert.equal(say('YES'), TEXT.helped);
  assert.equal(say('1'), TEXT.saved);
  assert.equal(say(null), TEXT.textOnly);
  let [tip] = tips.results(db, false).tips;
  assert.deepEqual([tip.sent, tip.yes, tip.no, tip.changed], [1, 1, 0, 1]);
  assert.equal(say('NO'), TEXT.notHelped);
  [tip] = tips.results(db, false).tips;
  assert.deepEqual([tip.yes, tip.no, tip.changed], [0, 1, 0], 'changing the answer does not count twice');

  db.exec("UPDATE deliveries SET whatsapp_id = 'has-the-number-in-it'");
  assert.equal(say('STOP'), TEXT.stopped);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM families WHERE phone IS NOT NULL').get().n, 0, 'the number is deleted');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM deliveries WHERE whatsapp_id IS NOT NULL').get().n, 0, 'message ids can contain the number');
  assert.equal(say('Hi'), TEXT.welcome);
});

test('the week starts on Monday in Calabar, not in London', () => {
  assert.equal(tips.weekOf(NOW), '2026-12-14');
  assert.equal(tips.weekOf(new Date('2026-12-20T22:30:00Z')), '2026-12-14', 'Sunday 11:30 PM in Calabar');
  assert.equal(tips.weekOf(new Date('2026-12-20T23:30:00Z')), '2026-12-21', 'Monday 12:30 AM in Calabar');
});

test('last week and four weeks ago fill in by themselves, and examples never mix with real prices', () => {
  const db = setUp(null), ago = weeks => new Date(+NOW - weeks * 7 * 24 * 3600 * 1000);
  tips.savePrices(db, input(both('Rice', 2000, 2200)), ago(1));
  tips.savePrices(db, input(both('Rice', 1900, 1900)), ago(4));
  tips.savePrices(db, input(both('Rice', 9000, 9000), true), ago(1));
  tips.savePrices(db, input(both('Rice', 2400, 2400)), NOW);
  const view = tips.weekView(db, false, NOW);
  assert.equal(view.lastWeek.Rice, 2100);
  assert.equal(view.lastMonth.Rice, 1900);
  assert.equal(view.tip.kind, 'rise');
  assert.doesNotMatch(view.tip.message, /example/);
  assert.equal(tips.weekView(db, true, NOW).lastWeek.Rice, 9000);
});

test('bad prices are refused and the saved ones stay', () => {
  const db = setUp();
  const bad = [null, {}, input([]), input([{ slot: 2, food: 'Rice', price: 1, kg: 1 }]), input([{ slot: 0, food: 'Gold', price: 1, kg: 1 }]), input([{ slot: 0, food: 'Rice', price: -5, kg: 1 }]),
    input([{ slot: 0, food: 'Rice', price: 100, kg: 0 }]), input([{ slot: 0, food: 'Rice', price: '100', kg: 1 }]), input([{ slot: 0, food: 'Rice', price: NaN, kg: 1 }]), input([null]),
    input([both('Rice', 1, 1)[0], both('Rice', 1, 1)[0]]), { ...SWAP, markets: ['Watt', ' watt '] }, { ...SWAP, markets: ['', 'B'] }];
  for (const b of bad) assert.throws(() => tips.savePrices(db, b, NOW), Error, JSON.stringify(b));
  assert.equal(tips.weekView(db, false, NOW).rows.length, 4);
});

test('warns about likely typing mistakes', () => {
  const db = setUp(input(both('Garri', 950, 9500)));
  assert.match(tips.weekView(db, false, NOW).tip.warnings[0], /Garri is very different at the two markets/);
});

test('a tip goes out only after a check, only once, and then its prices are locked', async () => {
  const db = setUp();
  await assert.rejects(send(db), /No family has joined/);
  reply(db, '1', 'JOIN', NOW);
  await assert.rejects(send(db, undefined, undefined, { checked: false }), /check the tip first/);
  await assert.rejects(send(db, undefined, undefined, { message: 'old text' }), /has changed/);
  await send(db);
  await assert.rejects(send(db), /already has/);
  assert.throws(() => tips.savePrices(db, SWAP, NOW), /locked/);
  reply(db, '2', 'JOIN', NOW);
  assert.equal((await send(db)).sent, 1, 'a family that joined later still gets it');
});

test('double pressing Send does not send twice', async () => {
  const db = setUp();
  reply(db, '1', 'JOIN', NOW);
  let count = 0;
  const slow = { sendTip: () => new Promise(done => { count++; setTimeout(() => done('x'), 20); }) };
  const both = await Promise.allSettled([send(db, slow), send(db, slow)]);
  assert.equal(count, 1);
  assert.equal(both[1].status, 'rejected');
});

test('if sending fails, only the ones that failed are tried again', async () => {
  const db = setUp();
  for (const phone of ['1', '2']) reply(db, phone, 'JOIN', NOW);
  const down = { sendTip: async () => { throw new Error('no network'); } };
  assert.deepEqual(await send(db, down), { sent: 0, failed: 2, problem: 'no network' });
  tips.savePrices(db, SWAP, NOW); // nobody got it, so prices are not locked
  const got = [], half = { sendTip: async phone => { if (phone === '2' && !got.includes('1x')) throw new Error('refused'); got.push(phone); } };
  assert.equal((await send(db, half)).failed, 1);
  got.push('1x');
  assert.deepEqual(await send(db, half), { sent: 1, failed: 0, problem: null });
  assert.deepEqual(got, ['1', '1x', '2']);
});

test('someone who leaves while tips are going out gets nothing', async () => {
  const db = setUp();
  for (const phone of ['1', '2']) reply(db, phone, 'JOIN', NOW);
  const got = [];
  await send(db, { sendTip: async phone => { got.push(phone); reply(db, '2', 'STOP', NOW); } });
  assert.deepEqual(got, ['1']);
});

test('example prices are labelled, and cannot go to real families', async () => {
  const db = setUp(null);
  tips.loadExample(db, NOW);
  reply(db, '1', 'JOIN', NOW);
  const { message } = tips.weekView(db, true, NOW).tip;
  assert.match(message, /example prices/);
  const order = { example: true, checked: true, message };
  await assert.rejects(tips.sendTip(db, createTest(db), { mode: 'live', examplesAllowed: false }, order, NOW), /cannot be sent/);
  assert.equal((await tips.sendTip(db, createTest(db), TEST, order, NOW)).sent, 1);
});

test('live mode refuses to start without keys and a password', () => {
  assert.equal(loadConfig({}).host, '127.0.0.1');
  assert.throws(() => loadConfig({ MODE: 'live' }), /WHATSAPP_TOKEN/);
  const keys = { MODE: 'live', WHATSAPP_TOKEN: 'a', WHATSAPP_PHONE_NUMBER_ID: 'b', WHATSAPP_APP_SECRET: 'c', WHATSAPP_VERIFY_TOKEN: 'd' };
  assert.throws(() => loadConfig(keys), /ADMIN_PASSWORD/);
  assert.throws(() => loadConfig({ ...keys, ADMIN_PASSWORD: 'short' }), /at least 10/);
  assert.equal(loadConfig({ ...keys, ADMIN_PASSWORD: 'long enough' }).examplesAllowed, false);
});

test('the WhatsApp slot sends the right request', async () => {
  const calls = [];
  const meta = createMeta(KEYS, async (url, options) => { calls.push({ url, body: JSON.parse(options.body), auth: options.headers.Authorization }); return { ok: true, json: async () => ({ messages: [{ id: 'm1' }] }) }; });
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

async function withServer(config, db, whatsapp, work) {
  const server = createApp(config, db, whatsapp);
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  try { await work(`http://127.0.0.1:${server.address().port}`); } finally { server.closeAllConnections(); server.close(); }
}
const post = (url, data, headers = {}) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: typeof data === 'string' ? data : JSON.stringify(data) });

test('the webhook answers real WhatsApp messages once, and refuses fakes', async () => {
  const db = setUp(null), sent = [];
  const meta = createMeta(KEYS, async (url, options) => { sent.push(JSON.parse(options.body)); return { ok: true, json: async () => ({ messages: [{ id: 'm' }] }) }; });
  await withServer({ mode: 'live', password: 'long enough', examplesAllowed: false, whatsapp: KEYS }, db, meta, async base => {
    const ask = word => fetch(`${base}/webhook?hub.mode=subscribe&hub.verify_token=${word}&hub.challenge=42`);
    assert.equal(await (await ask('word')).text(), '42');
    assert.equal((await ask('wrong')).status, 403);

    const body = number => JSON.stringify({ entry: [{ changes: [{ value: { metadata: { phone_number_id: number }, messages: [{ id: 'wamid.1', from: '234800', type: 'text', text: { body: 'JOIN' } }] } }] }] });
    const signed = text => ({ 'X-Hub-Signature-256': 'sha256=' + crypto.createHmac('sha256', 'secret').update(text).digest('hex') });
    assert.equal((await post(`${base}/webhook`, body('111'))).status, 401);
    assert.equal((await post(`${base}/webhook`, body('111'), signed('something else'))).status, 401);
    for (let i = 0; i < 2; i++) assert.equal((await post(`${base}/webhook`, body('111'), signed(body('111')))).status, 200);
    assert.equal((await post(`${base}/webhook`, body('222'), signed(body('222')))).status, 200);
    await new Promise(done => setTimeout(done, 50));
    assert.equal(sent.length, 1);
    assert.equal(sent[0].text.body, TEXT.joined);
    assert.doesNotMatch(JSON.stringify(db.prepare('SELECT * FROM seen_messages').all()), /wamid/);

    db.exec("INSERT INTO tips (week, example, kind, message, why, sent_at) VALUES ('2026-12-14', 0, 'none', 'm', 'w', '2026-12-16'); INSERT INTO deliveries (tip_id, family_id, status, whatsapp_id) VALUES (1, 1, 'sent', 'out.1')");
    const status = JSON.stringify({ entry: [{ changes: [{ value: { metadata: { phone_number_id: '111' }, statuses: [{ id: 'out.1', status: 'failed', errors: [{ title: 'Not on WhatsApp' }] }] } }] }] });
    await post(`${base}/webhook`, status, signed(status));
    await new Promise(done => setTimeout(done, 50));
    assert.equal(db.prepare('SELECT error FROM deliveries').get().error, 'Not on WhatsApp');
  });
});

test('the team page needs the password, and never shows phone numbers', async () => {
  const db = setUp();
  reply(db, '2348001234567', 'JOIN', NOW);
  await withServer({ mode: 'live', password: 'long enough', examplesAllowed: false }, db, createTest(db), async base => {
    const page = await fetch(base, { redirect: 'manual' });
    assert.equal(page.headers.get('location'), '/login');
    assert.equal((await fetch(`${base}/api/state`)).status, 401);
    assert.equal((await fetch(`${base}/api/state`, { headers: { Cookie: 'session=9999999999999.abc' } })).status, 401);
    const signIn = await post(`${base}/api/login`, { password: 'long enough' });
    const headers = { Cookie: signIn.headers.get('set-cookie').split(';')[0] };
    const answer = await (await fetch(`${base}/api/state`, { headers })).text();
    assert.match(answer, /Family 1/);
    assert.doesNotMatch(answer, /2348001234567/);
    assert.equal((await fetch(`${base}/phone`, { headers })).status, 404, 'no test phone in live mode');
    assert.equal((await post(`${base}/api/chat`, { phone: 'test-phone-1', text: 'JOIN' }, headers)).status, 404);
    for (let i = 0; i < 10; i++) assert.equal((await post(`${base}/api/login`, { password: 'guess' })).status, 401);
    assert.equal((await post(`${base}/api/login`, { password: 'long enough' })).status, 429);
  });
});

test('odd requests get a clear answer and do not stop the server', async () => {
  const db = setUp(null);
  await withServer({ ...TEST, password: '' }, db, createTest(db), async base => {
    assert.equal((await post(`${base}/api/prices`, '{broken')).status, 400);
    assert.equal((await post(`${base}/api/prices`, 'null')).status, 400);
    assert.equal((await post(`${base}/api/prices`, 'x'.repeat(300000))).status, 413);
    assert.equal((await fetch(`${base}/api/prices`, { method: 'POST', body: '{}', headers: { 'Content-Type': 'text/plain' } })).status, 415);
    assert.equal((await fetch(`${base}/../.env`)).status, 404);
    assert.equal((await fetch(`${base}/constructor`)).status, 404);
    assert.equal((await post(`${base}/webhook`, {})).status, 401);
    assert.equal((await post(`${base}/api/chat`, { phone: '2348001234567', text: 'JOIN' })).status, 400);
    const chat = await (await post(`${base}/api/chat`, { phone: 'test-phone-1', text: '<script>' })).json();
    assert.equal(chat.messages.length, 2);
    assert.deepEqual(await (await fetch(`${base}/health`)).json(), { ok: true });
  });
});
