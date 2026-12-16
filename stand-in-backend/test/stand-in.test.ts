// The temporary stand-in backend, and the contract between it and the bot. Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { loadConfig, type Config } from '../../bot/src/config.ts';
import { createHttpBackend } from '../../bot/src/backend.ts';
import { reply, TEXT } from '../../bot/src/conversation.ts';
import { createTest, type WhatsApp } from '../../bot/src/whatsapp.ts';
import { createApp } from '../../bot/src/server.ts';
import { openDb, one, type Db } from '../src/db.ts';
import { createStandIn } from '../src/standin.ts';
import { start } from '../src/start.ts';
import * as tips from '../src/tips.ts';
import * as bookings from '../src/bookings.ts';
import { addressFor } from '../../bot/src/whatsapp.ts';
import { RateBook, type RateStatus } from '../../model/rates.ts';
import { checkWording, requestBody, styleHint, writerSettings } from '../tip-writer/writer.ts';

const NOW = new Date('2026-12-16T10:00:00Z'); // a Wednesday
const BACKEND_KEY = 'backend-key-at-least-20-characters';
const config = (changes: Partial<Config> = {}): Config => ({ ...loadConfig({}), ...changes });
const TEST = config();
const LIVE = config({ mode: 'live', password: 'long enough', examplesAllowed: false });
type Price = { slot: number; food: string; price: unknown; kg: unknown } | null;
const both = (food: string, a: number, b: number, kg = 1): Price[] => [{ slot: 0, food, price: a, kg }, { slot: 1, food, price: b, kg }];
const input = (prices: Price[], example = false) => ({ example, markets: ['Watt Market', 'Marian Market'], prices });
const SWAP = input([...both('Rice', 9800, 10000, 4), ...both('Garri', 3800, 3880, 4)]);
const count = (db: Db, sql: string) => one<{ n: number }>(db, sql)!.n;

function setUp(prices: tips.PricesInput | null = SWAP): Db {
  const db = openDb(':memory:');
  if (prices) tips.savePrices(db, prices, NOW);
  return db;
}
const join = (db: Db, address: string) => createStandIn(db, () => NOW).join(address);
const send = (db: Db, whatsapp: Pick<WhatsApp, 'sendTip'> = createTest(), settings: Pick<Config, 'examplesAllowed'> = TEST, extra: Partial<tips.SendOrder> = {}) =>
  tips.sendTip(db, whatsapp, settings, { example: false, checked: true, message: tips.weekView(db, false, NOW).tip?.message, ...extra }, NOW);

test('a family joins, gets the tip, answers and leaves, through the bot and the stand-in', async () => {
  const db = setUp(), backend = createStandIn(db, () => NOW);
  const say = (text: string | null) => reply(backend, '234800', text);
  assert.equal(await say('Hi'), TEXT.welcome);
  assert.equal(count(db, 'SELECT COUNT(*) AS n FROM families'), 0, 'nothing is saved for people who have not joined');
  assert.equal(await say('join'), TEXT.joined);
  assert.equal(await say('TIP'), TEXT.noTip, 'an unsent tip is not shown');
  assert.equal(await say('YES'), TEXT.nothingToAnswer);
  assert.deepEqual(await send(db), { sent: 1, failed: 0, problem: null });
  assert.match(await say('TIP'), /Swap 1 kg of rice for garri and save about ₦1,500/);
  assert.equal(await say('1'), TEXT.help, '1 means nothing before YES');
  assert.equal(await say('YES'), TEXT.helped);
  assert.equal(await say('1'), TEXT.saved);
  let [tip] = tips.results(db, false).tips;
  assert.deepEqual([tip.sent, tip.yes, tip.no, tip.changed], [1, 1, 0, 1]);
  assert.equal(await say('NO'), TEXT.notHelped);
  [tip] = tips.results(db, false).tips;
  assert.deepEqual([tip.yes, tip.no, tip.changed], [0, 1, 0], 'changing the answer does not count twice');

  db.exec("UPDATE deliveries SET whatsapp_id = 'has-the-number-in-it'");
  assert.equal(await say('STOP'), TEXT.stopped);
  assert.equal(count(db, 'SELECT COUNT(*) AS n FROM families WHERE phone IS NOT NULL'), 0, 'the number is deleted');
  assert.equal(count(db, 'SELECT COUNT(*) AS n FROM deliveries WHERE whatsapp_id IS NOT NULL'), 0, 'message ids can contain the number');
});

test('the contract over HTTP: the bot’s client and the stand-in agree', async () => {
  const db = setUp();
  const { extra } = start(config({ backendKey: BACKEND_KEY }), createTest(), db, new RateBook());
  const server = createApp(config({ backendKey: BACKEND_KEY }), createTest(), createStandIn(db), extra);
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    const backend = createHttpBackend(base, BACKEND_KEY);
    assert.deepEqual(await backend.seen('a1'), { joined: false });
    assert.equal(await backend.join('a1'), 'joined');
    assert.equal(await backend.join('a1'), 'already');
    assert.equal(await backend.latestTip('a1'), null);
    assert.equal(await backend.answer('a1', 'yes'), 'nothing-to-answer');
    await send(db);
    assert.match(await backend.latestTip('a1') || '', /Swap/);
    assert.equal(await backend.answer('a1', 'changed'), 'yes-first');
    assert.equal(await backend.answer('a1', 'yes'), 'saved');
    await backend.failed('unknown', 'x');
    assert.equal(await backend.stop('a1'), 'stopped');
    assert.equal(await backend.stop('a1'), 'not-joined');

    const wrongKey = createHttpBackend(base, 'wrong-key-of-twenty-characters');
    await assert.rejects(wrongKey.seen('a1'), /status 401/);
    const bad = await fetch(`${base}/bot/answer`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${BACKEND_KEY}` }, body: JSON.stringify({ address: 'a1', answer: 'maybe' }) });
    assert.equal(bad.status, 400);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});

test('the week starts on Monday in Calabar, not in London', () => {
  assert.equal(tips.weekOf(NOW), '2026-12-14');
  assert.equal(tips.weekOf(new Date('2026-12-20T22:30:00Z')), '2026-12-14', 'Sunday 11:30 PM in Calabar');
  assert.equal(tips.weekOf(new Date('2026-12-20T23:30:00Z')), '2026-12-21', 'Monday 12:30 AM in Calabar');
});

test('last week and four weeks ago fill in by themselves, and examples never mix with real prices', () => {
  const db = setUp(null), ago = (weeks: number) => new Date(+NOW - weeks * 7 * 24 * 3600 * 1000);
  tips.savePrices(db, input(both('Rice', 2000, 2200)), ago(1));
  tips.savePrices(db, input(both('Rice', 1900, 1900)), ago(4));
  tips.savePrices(db, input(both('Rice', 9000, 9000), true), ago(1));
  tips.savePrices(db, input(both('Rice', 2400, 2400)), NOW);
  const view = tips.weekView(db, false, NOW);
  assert.equal(view.lastWeek.Rice, 2100);
  assert.equal(view.lastMonth.Rice, 1900);
  assert.equal(view.tip?.kind, 'rise', 'rice jumped 14% since last week, and rice is not one the model is trusted for');
  assert.doesNotMatch(view.tip?.message || '', /example/);
  assert.equal(tips.weekView(db, true, NOW).lastWeek.Rice, 9000);
});

test('bad prices are refused and the saved ones stay', () => {
  const db = setUp();
  const rice = both('Rice', 1, 1)[0];
  const bad: (tips.PricesInput | null)[] = [null, {}, input([]), input([{ slot: 2, food: 'Rice', price: 1, kg: 1 }]), input([{ slot: 0, food: 'Gold', price: 1, kg: 1 }]), input([{ slot: 0, food: 'Rice', price: -5, kg: 1 }]),
    input([{ slot: 0, food: 'Rice', price: 100, kg: 0 }]), input([{ slot: 0, food: 'Rice', price: '100', kg: 1 }]), input([{ slot: 0, food: 'Rice', price: NaN, kg: 1 }]), input([null]),
    input([rice, rice]), { ...SWAP, markets: ['Watt', ' watt '] }, { ...SWAP, markets: ['', 'B'] }];
  for (const b of bad) assert.throws(() => tips.savePrices(db, b, NOW), Error, JSON.stringify(b));
  assert.equal(tips.weekView(db, false, NOW).rows.length, 4);
});

test('warns about likely typing mistakes', () => {
  const db = setUp(input(both('Garri', 950, 9500)));
  assert.match(tips.weekView(db, false, NOW).tip?.warnings[0] || '', /Garri is very different at the two markets/);
});

test('a tip goes out only after a check, only once, and then its prices are locked', async () => {
  const db = setUp();
  await assert.rejects(send(db), /No family has joined/);
  await join(db, '1');
  await assert.rejects(send(db, undefined, undefined, { checked: false }), /check the tip first/);
  await assert.rejects(send(db, undefined, undefined, { message: 'old text' }), /has changed/);
  await send(db);
  await assert.rejects(send(db), /already has/);
  assert.throws(() => tips.savePrices(db, SWAP, NOW), /locked/);
  await join(db, '2');
  assert.equal((await send(db)).sent, 1, 'a family that joined later still gets it');
});

test('double pressing Send does not send twice', async () => {
  const db = setUp();
  await join(db, '1');
  let calls = 0;
  const slow = { sendTip: () => new Promise<string>(done => { calls++; setTimeout(() => done('x'), 20); }) };
  const twice = await Promise.allSettled([send(db, slow), send(db, slow)]);
  assert.equal(calls, 1);
  assert.equal(twice[1].status, 'rejected');
});

test('if sending fails, only the ones that failed are tried again', async () => {
  const db = setUp();
  for (const phone of ['1', '2']) await join(db, phone);
  const down = { sendTip: async (): Promise<string> => { throw new Error('no network'); } };
  assert.deepEqual(await send(db, down), { sent: 0, failed: 2, problem: 'no network' });
  tips.savePrices(db, SWAP, NOW); // nobody got it, so prices are not locked
  const got: string[] = [];
  const half = { sendTip: async (phone: string) => { if (phone === '2' && !got.includes('1x')) throw new Error('refused'); got.push(phone); return undefined; } };
  assert.equal((await send(db, half)).failed, 1);
  got.push('1x');
  assert.deepEqual(await send(db, half), { sent: 1, failed: 0, problem: null });
  assert.deepEqual(got, ['1', '1x', '2']);
});

test('someone who leaves while tips are going out gets nothing', async () => {
  const db = setUp(), backend = createStandIn(db, () => NOW);
  for (const phone of ['1', '2']) await join(db, phone);
  const got: string[] = [];
  await send(db, { sendTip: async (phone: string) => { got.push(phone); await backend.stop('2'); return undefined; } });
  assert.deepEqual(got, ['1']);
});

test('example prices are labelled, and cannot go to real families', async () => {
  const db = setUp(null);
  tips.loadExample(db, NOW);
  await join(db, '1');
  const message = tips.weekView(db, true, NOW).tip?.message || '';
  assert.match(message, /example prices/);
  assert.match(message, /Garri will likely cost more in 3 months/, 'in December the model is sure about the example garri prices');
  assert.equal(tips.weekView(db, false, NOW).tip, null, 'the example year never mixes with real prices');
  const order = { example: true, checked: true, message };
  await assert.rejects(tips.sendTip(db, createTest(), { examplesAllowed: false }, order, NOW), /cannot be sent/);
  assert.equal((await tips.sendTip(db, createTest(), TEST, order, NOW)).sent, 1);
});

test('the team page needs the password, and never shows phone numbers', async () => {
  const db = setUp();
  await join(db, '2348001234567');
  const whatsapp = createTest();
  const { backend, extra } = start(LIVE, whatsapp, db, new RateBook());
  const server = createApp(LIVE, whatsapp, backend, extra);
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const post = (url: string, data: unknown, headers: Record<string, string> = {}) =>
    fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: typeof data === 'string' ? data : JSON.stringify(data) });
  try {
    assert.equal((await fetch(base, { redirect: 'manual' })).headers.get('location'), '/login');
    assert.equal((await fetch(`${base}/api/state`)).status, 401);
    const signIn = await post(`${base}/api/login`, { password: 'long enough' });
    const headers = { Cookie: (signIn.headers.get('set-cookie') || '').split(';')[0] };
    const answer = await (await fetch(`${base}/api/state`, { headers })).text();
    assert.match(answer, /Family 1/);
    assert.doesNotMatch(answer, /2348001234567/);
    assert.equal((await post(`${base}/bot/seen`, { address: '2348001234567' })).status, 404, 'contract calls are off without BACKEND_KEY');
    assert.equal((await post(`${base}/api/prices`, '{broken', headers)).status, 400);
    assert.equal((await post(`${base}/api/prices`, { markets: ['A', 'B'], prices: [] }, headers)).status, 400);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});

test('demo bookings: welcomed on WhatsApp straight away and joined to the weekly tips, once per number, deleted on STOP', async () => {
  for (const typed of ['0803 123 4567', '08031234567', '+234 803 123 4567', '2348031234567', '(0803) 123-4567']) assert.equal(bookings.normalisePhone(typed), '+2348031234567', typed);
  for (const bad of ['12345', '0603 123 4567', '+44 20 7946 0958', '0803 123 456', 'call me', 8031234567]) assert.equal(bookings.normalisePhone(bad), null, String(bad));
  assert.equal(addressFor({ status: () => ({ provider: 'baileys', state: 'connected', qr: null, number: null }) }, '+2348031234567'), '2348031234567@s.whatsapp.net');
  assert.equal(addressFor({ status: () => ({ provider: 'meta', state: 'ready', qr: null, number: null }) }, '+2348031234567'), '2348031234567');

  const db = setUp(null), whatsapp = createTest(), sent: string[] = [];
  const counting = { ...whatsapp, sendTip: async (to: string, text: string, at: string) => { sent.push(to); return whatsapp.sendTip(to, text, at); } };
  assert.throws(() => bookings.book(db, { name: 'A', phone: '08031234567' }), /your name/);
  assert.throws(() => bookings.book(db, { name: 'Ada <b>', phone: '08031234567' }), /your name/);
  assert.throws(() => bookings.book(db, { name: 'Ada Obi', phone: '12345' }), /Nigerian mobile number/);
  const { id } = bookings.book(db, { name: 'Ada  Obi', phone: '0803 123 4567' }, NOW);
  assert.equal(bookings.book(db, { name: 'Ada Obi', phone: '+2348031234567' }, NOW).id, id, 'booking twice keeps one row');
  const [listed] = bookings.list(db);
  assert.deepEqual(listed, { id, name: 'Ada Obi', phoneEnd: '567', booked: '2026-12-16', invited: null }, 'one row, and only the last 3 digits');

  // Booking twice at once, then again later: one welcome.
  await Promise.all([bookings.welcome(db, counting, id, NOW), bookings.welcome(db, counting, id, NOW)]);
  await bookings.welcome(db, counting, id, NOW);
  assert.deepEqual(sent, ['+2348031234567'], 'one welcome per number');
  assert.match(whatsapp.chat('+2348031234567')[0].text, /^Hello Ada 👋 Thanks for booking a demo with \*Cort\*![\s\S]*one free food tip every week[\s\S]*Reply \*STOP\*/);
  assert.equal(bookings.list(db)[0].invited, '2026-12-16');
  const standIn = createStandIn(db, () => NOW);
  assert.deepEqual(await standIn.seen('+2348031234567'), { joined: true }, 'they now get the weekly tip');
  await assert.rejects(bookings.invite(db, counting, id, NOW), /already has the welcome/);
  await assert.rejects(bookings.invite(db, counting, 999, NOW), /gone/);

  // WhatsApp down when they book: nothing is saved as sent, and the team page's "Send welcome" tries again.
  const { id: second } = bookings.book(db, { name: 'Bassey Eyo', phone: '0805 765 4321' }, NOW);
  const warn = console.warn;
  console.warn = () => {};
  try {
    await bookings.welcome(db, { ...whatsapp, sendTip: async () => { throw new Error('WhatsApp is not linked'); } }, second, NOW);
  } finally { console.warn = warn; }
  assert.equal(bookings.list(db).find(b => b.id === second)!.invited, null);
  assert.deepEqual(await standIn.seen('+2348057654321'), { joined: false });
  await bookings.invite(db, counting, second, NOW);
  assert.deepEqual(await standIn.seen('+2348057654321'), { joined: true });
  assert.equal(await standIn.stop('+2348057654321'), 'stopped');

  assert.equal(await standIn.stop('+2348031234567'), 'stopped');
  assert.equal(bookings.list(db).length, 0, 'STOP deletes the number from bookings too');
  assert.equal(count(db, 'SELECT COUNT(*) AS n FROM bookings WHERE phone IS NOT NULL OR address IS NOT NULL'), 0);
});

test("a booking gets this week's tip straight away; a demo number gets the welcome and a tip every time it books", async () => {
  const db = setUp(), whatsapp = createTest(), standIn = createStandIn(db, () => NOW);
  const demo = bookings.demoPhones({ DEMO_PHONES: '0812 000 0001, not a number' });
  assert.deepEqual([...demo], ['+2348120000001'], 'set on the host, not in the code');
  const bookAndWelcome = async (name: string, phone: string) => {
    const booked = bookings.book(db, { name, phone }, NOW);
    await bookings.welcome(db, whatsapp, booked.id, NOW, demo.has(booked.phone));
    return whatsapp.chat(booked.phone).map(m => m.text);
  };
  const draft = tips.weekView(db, false, NOW).tip!.message;

  // Before the team sends this week's tip: a family gets the welcome only, the demo number gets the tip as well.
  assert.equal((await bookAndWelcome('Ada Obi', '0803 123 4567')).length, 1);
  const demoChat = await bookAndWelcome('Team Demo', '0812 000 0001');
  assert.deepEqual([demoChat.length, demoChat[1]], [2, draft]);
  assert.equal(count(db, 'SELECT COUNT(*) AS n FROM tips'), 0, 'showing it to the demo number does not send it to anyone else');

  // After it is sent, a new family gets it straight after the welcome, and their YES is counted.
  assert.equal((await send(db, whatsapp)).sent, 2);
  const bassey = await bookAndWelcome('Bassey Eyo', '0805 765 4321');
  assert.deepEqual([bassey.length, bassey[1]], [2, draft]);
  assert.equal(await standIn.answer('+2348057654321', 'yes'), 'saved');

  // Booking again: a family gets nothing more; the demo number gets the welcome and the tip again.
  assert.equal((await bookAndWelcome('Ada Obi', '0803 123 4567')).length, 2, 'Ada: the welcome, then the tip sent to every family');
  const again = await bookAndWelcome('Team Demo', '0812 000 0001');
  assert.equal(again.length, 5, 'welcome + tip, the weekly tip, then welcome + tip again');
  assert.match(again[3], /Thanks for booking a demo/);
  assert.equal(again[4], draft);
});

test('the website, the model and the booking form are open to all; invitations need the password', async () => {
  const db = setUp(null), whatsapp = createTest();
  const { backend, extra } = start(LIVE, whatsapp, db, new RateBook());
  const server = createApp(LIVE, whatsapp, backend, extra);
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const post = (url: string, data: unknown) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  try {
    const model = await fetch(`${base}/model/model.json`);
    assert.equal(model.status, 200);
    assert.ok(Array.isArray(((await model.json()) as { trusted: unknown }).trusted));
    assert.equal((await fetch(`${base}/website`, { redirect: 'manual' })).headers.get('location'), '/website/');
    // Page scripts are TypeScript; the browser gets them as JavaScript, with the types stripped.
    const rules = await fetch(`${base}/model/rules.ts`);
    assert.equal(rules.status, 200);
    assert.match(rules.headers.get('content-type') || '', /^text\/javascript/);
    const rulesCode = await rules.text();
    assert.match(rulesCode, /export function decideTip\(foods\s*, markets\s*, s\s*= SETTINGS\)/, 'types stripped from rules.ts');
    assert.doesNotMatch(rulesCode, /: FoodPrices\[\]|interface Settings/);
    const login = await fetch(`${base}/login.js`);
    assert.equal(login.status, 200, 'the sign-in script needs no sign-in');
    assert.doesNotMatch(await login.text(), / as HTMLFormElement/);
    for (const page of ['/team.js', '/link.js', '/tip-page.js']) assert.equal((await fetch(`${base}${page}`, { redirect: 'manual' })).status, 302, `${page} needs sign-in`);
    for (const sneaky of ['/website/../bot/src/config.ts', '/website/%2e%2e/.env', '/website/.env', '/model/train.py', '/model/test.ts']) {
      assert.notEqual((await fetch(`${base}${sneaky}`, { redirect: 'manual' })).status, 200, sneaky);
    }
    assert.equal((await post(`${base}/api/book-demo`, { name: 'Ada Obi', phone: '0803 123 4567' })).status, 200, 'no sign-in needed');
    const refused = await post(`${base}/api/book-demo`, { name: 'Ada Obi', phone: '123' });
    assert.equal(refused.status, 400);
    assert.match(((await refused.json()) as { error: string }).error, /Nigerian mobile number/);
    assert.equal((await post(`${base}/api/invite`, { id: 1 })).status, 401, 'only the team can resend the welcome');
    assert.equal((await fetch(`${base}/api/bookings`)).status, 401);
    let limited = 0;
    for (let i = 0; i < 10; i++) if ((await post(`${base}/api/book-demo`, { name: 'Ada Obi', phone: '0803 123 4567' })).status === 429) limited++;
    assert.ok(limited >= 1, 'no more than 10 bookings an hour from one computer');
  } finally {
    server.closeAllConnections();
    server.close();
  }
});

test('rice is predicted only once the exchange-rate feed has this month, and the team page shows the rate', async () => {
  const db = setUp(null), riceOnly = input(both('Rice', 2000, 2100));
  tips.savePrices(db, riceOnly, new Date('2026-11-18T10:00:00Z'));
  tips.savePrices(db, riceOnly, NOW);
  const riceCheck = () => tips.weekView(db, false, NOW).tip!.checks.find(c => c.name === 'Prediction')!.text;

  const { extra } = start(TEST, createTest(), db, new RateBook());
  assert.match(riceCheck(), /naira-to-dollar rate to predict rice/, 'no feed: rice waits for the rate');
  const empty = await extra.api['GET /api/state']({ url: new URL('http://x/api/state'), body: {} }) as { rate: RateStatus };
  assert.equal(empty.rate.month, null);

  const book = new RateBook(), cbn = (rows: unknown) => (async () => new Response(JSON.stringify(rows))) as typeof fetch;
  await book.refresh(cbn([{ ratedate: 'November-18-2026', weightedAvgRate: '1365.06' }, { ratedate: 'December-15-2026', weightedAvgRate: '1398.68' }]));
  const fed = start(TEST, createTest(), db, book);
  assert.doesNotMatch(riceCheck(), /naira-to-dollar/, 'with the CBN rate, rice is judged by the model');
  const state = await fed.extra.api['GET /api/state']({ url: new URL('http://x/api/state'), body: {} }) as { rate: RateStatus };
  assert.equal(state.rate.month, '2026-12'); assert.equal(state.rate.nairaPerDollar, 1398.68); assert.equal(state.rate.lastDay, '2026-12-15');
});

test('the AI tip writer is off without a key, and its wording must keep the facts', () => {
  assert.equal(writerSettings({}), null, 'no GROQ_API_KEY: the fixed wording is used');
  const groq = writerSettings({ GROQ_API_KEY: 'gsk_x' })!;
  assert.equal(groq.url, 'https://api.groq.com/openai/v1/chat/completions');
  assert.equal(groq.model, 'openai/gpt-oss-120b', 'a sensible model when GROQ_MODEL is empty');
  assert.equal(writerSettings({ GROQ_API_KEY: 'gsk_x', GROQ_MODEL: 'openai/gpt-oss-20b' })!.model, 'openai/gpt-oss-20b');
  // GPT-OSS thinks first: low effort, thinking left out of the reply, and room for it. Other models get neither setting.
  const facts = { kind: 'predict', message: 'Garri will likely cost more.', why: 'x' };
  const thinking = requestBody(facts, 'openai/gpt-oss-20b', 'hint') as Record<string, unknown>;
  assert.equal(thinking.reasoning_effort, 'low');
  assert.equal(thinking.include_reasoning, false);
  assert.ok((thinking.max_completion_tokens as number) >= 1000);
  assert.equal('reasoning_effort' in requestBody(facts, 'llama-3.1-8b-instant', 'hint'), false);
  assert.match(JSON.stringify(thinking.messages), /Garri will likely cost more\..*hint/);
  assert.equal(checkWording(facts, '<think>Let me plan.</think>Garri may cost more soon, but it can be wrong.'), 'Garri may cost more soon, but it can be wrong.', 'thinking in <think> tags is dropped');
  const market = { kind: 'market', message: '*Rice is ₦500 less per kg at Watt Market.*', why: '' };
  assert.equal(checkWording(market, ' "Rice costs ₦500 less per kg at *Watt Market* this week." '), 'Rice costs ₦500 less per kg at *Watt Market* this week.');
  assert.equal(checkWording(market, 'Rice is cheaper at Watt Market.'), null, 'a dropped price is refused');
  assert.equal(checkWording(market, 'Rice is ₦500 less at Watt Market. Stock up now!'), null, '"stock up" is refused');
  assert.equal(checkWording(market, 'x'.repeat(451) + '₦500'), null, 'too long is refused');
  const predict = { kind: 'predict', message: 'Garri will likely cost more. It was right 9 times in 10 before, so it can be wrong.', why: '' };
  assert.equal(checkWording(predict, 'Garri will likely cost more. Right 9 times in 10.'), null, 'a prediction must say it can be wrong');
  assert.ok(checkWording(predict, 'Garri may soon cost more. Our model was right 9 times in 10, but it can be wrong.'));
  assert.ok(checkWording(predict, 'Good morning! 👋 Garri will likely cost more soon, so *buy what you need now*. Our model has been right 9 times out of 10, but it can still be wrong.'), '"out of 10" and "can still be wrong" are fine');
  assert.equal(checkWording(predict, 'Garri will cost more. Right 8 times out of 10, but it can be wrong.'), null, 'a changed number is refused');
  // Each week gets a different style hint, so the messages do not read like a template.
  const saturday = new Date('2026-12-19T07:00:00');
  assert.match(styleHint(saturday, () => 0), /greeting "Good morning!"; angle: so the family does not have to cut down on meals; today is Saturday/);
  assert.notEqual(styleHint(saturday, () => 0), styleHint(saturday, () => 0.99));
});

test('the AI wording shows on the team page once ready, is what gets sent, and the fixed wording is kept if the AI fails', async () => {
  try {
    const db = setUp();
    await join(db, '1');
    const fixed = tips.weekView(db, false, NOW).tip!.message;
    tips.useWriter({ token: 'hf_x', model: 'some/model', url: 'http://x', timeoutMs: 1000 }, async facts => `Reworded: ${facts.message}`);
    assert.equal(tips.weekView(db, false, NOW).tip!.writer, 'ai-writing');
    await assert.rejects(send(db), /still wording/);
    await tips.aiDone();
    const view = tips.weekView(db, false, NOW).tip!;
    assert.equal(view.writer, 'ai');
    assert.match(view.message, /Reworded:/);
    assert.match(view.message, /Did this help\? Reply YES or NO\./, 'the date line and the YES/NO question stay');
    assert.equal((await send(db)).sent, 1);
    assert.match(one<{ message: string }>(db, 'SELECT message FROM tips')!.message, /Reworded:/, 'the wording the person checked is the one sent');

    const other = setUp();
    tips.useWriter({ token: 'hf_x', model: 'some/model', url: 'http://x', timeoutMs: 1000 }, async () => null);
    tips.weekView(other, false, NOW);
    await tips.aiDone();
    const kept = tips.weekView(other, false, NOW).tip!;
    assert.equal(kept.writer, 'rules');
    assert.equal(kept.message, fixed);
  } finally {
    tips.useWriter(null);
  }
});

test('the website on its own address may send bookings here; other websites may not; behind a proxy each visitor is counted apart', async () => {
  assert.throws(() => loadConfig({ WEBSITE_ORIGIN: 'http://techhyped.co' }), /https/);
  assert.equal(loadConfig({ WEBSITE_ORIGIN: 'https://techhyped.co/demo.html' }).websiteOrigin, 'https://techhyped.co');
  const settings = { ...LIVE, websiteOrigin: 'https://techhyped.co', trustProxy: true };
  const db = setUp(null), whatsapp = createTest();
  const { backend, extra } = start(settings, whatsapp, db, new RateBook());
  const server = createApp(settings, whatsapp, backend, extra);
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/book-demo`;
  const ask = (origin: string) => fetch(url, { method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': 'POST' } });
  const book = (origin: string, visitor: string) => fetch(url, { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', 'X-Forwarded-For': visitor }, body: JSON.stringify({ name: 'Ada Obi', phone: '0803 123 4567' }) });
  try {
    const ok = await ask('https://techhyped.co');
    assert.equal(ok.status, 204);
    assert.equal(ok.headers.get('access-control-allow-origin'), 'https://techhyped.co');
    assert.equal((await ask('https://evil.example')).status, 403);
    const booked = await book('https://techhyped.co', '1.1.1.1');
    assert.equal(booked.status, 200);
    assert.equal(booked.headers.get('access-control-allow-origin'), 'https://techhyped.co');
    assert.equal((await book('https://evil.example', '1.1.1.2')).headers.get('access-control-allow-origin'), null, 'other sites cannot read the answer');
    for (let i = 0; i < 9; i++) await book('https://techhyped.co', '1.1.1.1');
    assert.equal((await book('https://techhyped.co', '1.1.1.1')).status, 429, 'one visitor is limited');
    assert.equal((await book('https://techhyped.co', '2.2.2.2')).status, 200, 'another visitor behind the same proxy is not');
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
