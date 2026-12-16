// TEMPORARY STAND-IN BACKEND. The real backend replaces this folder.
// Weekly prices, the tip they lead to, and sending it. The tip rules themselves are the model: model/rules.ts.
import * as rules from '../../model/rules.ts';
import { many, one, run, together, type Db, type Family, type PriceRow, type Tip } from './db.ts';
import type { Config } from '../../bot/src/config.ts';
import type { WhatsApp } from '../../bot/src/whatsapp.ts';
import { errorText } from '../../bot/src/http.ts';
import { writeTip, writerSettings, type WriterSettings } from '../tip-writer/writer.ts';

export const FOODS = ['Rice', 'Garri', 'Beans', 'Yam', 'Onions'] as const;
export type Food = typeof FOODS[number];
type Averages = Partial<Record<Food, number>>;

const DAY = 24 * 60 * 60 * 1000;
const TIP_LASTS = 8 * DAY;

// A problem the team can fix, shown next to the button they pressed.
export class UserError extends Error {}

// The date in Calabar, whatever country the server is in.
const calabarDate = (now: Date) => new Date(now).toLocaleDateString('en-CA', { timeZone: 'Africa/Lagos' });
export function weekOf(now: Date): string {
  const day = new Date(calabarDate(now) + 'T00:00:00Z');
  day.setUTCDate(day.getUTCDate() - (day.getUTCDay() + 6) % 7);
  return day.toISOString().slice(0, 10);
}
const weeksBefore = (week: string, count: number) => new Date(Date.parse(week + 'T00:00:00Z') - count * 7 * DAY).toISOString().slice(0, 10);
const longDate = (now: Date) => new Date(now).toLocaleDateString('en-GB', { timeZone: 'Africa/Lagos', day: 'numeric', month: 'long', year: 'numeric' });
const isFood = (value: unknown): value is Food => FOODS.includes(value as Food);

// The naira-to-dollar rate by month, which rice's predictions need. start.ts points this at the CBN rates.
let rateMonths: () => Record<string, number> = () => ({});
export function useRates(months: () => Record<string, number>): void {
  rateMonths = months;
}

function pricesFor(db: Db, week: string, example: boolean): PriceRow[] {
  return many<PriceRow>(db, 'SELECT slot, market, food, price, kg FROM prices WHERE week = ? AND example = ?', week, +example);
}

// Average naira per kg of each food in one week, e.g. {Rice: 2400}
function averages(rows: PriceRow[]): Averages {
  const result: Averages = {};
  for (const food of FOODS) {
    const perKg = rows.filter(r => r.food === food).map(r => r.price / r.kg);
    if (perKg.length) result[food] = perKg.reduce((a, b) => a + b) / perKg.length;
  }
  return result;
}

export interface PricesInput {
  example?: unknown;
  markets?: unknown;
  prices?: unknown;
}

// Everything the team typed is checked here. Nothing is trusted.
function checkPrices(input: PricesInput | null | undefined): PriceRow[] {
  const markets = input?.markets;
  if (!Array.isArray(markets) || markets.length !== 2 || markets.some(m => typeof m !== 'string' || !m.trim() || m.length > 40)) throw new UserError('Give both markets a name of up to 40 letters.');
  const names = (markets as string[]).map(m => m.trim());
  if (names[0].toLowerCase() === names[1].toLowerCase()) throw new UserError('The two markets need different names.');
  if (!Array.isArray(input?.prices)) throw new UserError('No prices were sent.');
  const used = new Set<string>();
  const rows = (input.prices as unknown[]).map(item => {
    const { slot, food, price, kg } = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    if ((slot !== 0 && slot !== 1) || !isFood(food)) throw new UserError('Unknown food or market.');
    const where = `${food} at ${names[slot]}`;
    if (used.has(slot + food)) throw new UserError(`${where} was entered twice.`);
    used.add(slot + food);
    if (typeof price !== 'number' || !Number.isFinite(price) || price <= 0 || price > 1000000) throw new UserError(`${where}: enter a price between ₦1 and ₦1,000,000.`);
    if (typeof kg !== 'number' || !Number.isFinite(kg) || kg <= 0 || kg > 200) throw new UserError(`${where}: enter a size between 0 and 200 kg.`);
    return { slot, market: names[slot], food, price, kg };
  });
  if (!rows.length) throw new UserError('Enter at least one price and its size in kg.');
  return rows;
}

// Points out numbers that look like typing mistakes. A person decides.
function warnings(rows: PriceRow[], lastWeek: Averages): string[] {
  const found: string[] = [];
  const now = averages(rows);
  for (const food of FOODS) {
    const perKg = rows.filter(r => r.food === food).map(r => r.price / r.kg);
    if (perKg.length === 2 && Math.max(...perKg) > 1.5 * Math.min(...perKg)) found.push(`${food} is very different at the two markets. Check the price and kg.`);
    const current = now[food], before = lastWeek[food];
    if (current && before && (current > 1.5 * before || before > 1.5 * current)) found.push(`${food} is very different from last week. Check the price and kg.`);
  }
  return found;
}

const sentTip = (db: Db, week: string, example: boolean) => one<Tip>(db, 'SELECT * FROM tips WHERE week = ? AND example = ?', week, +example);

export function savePrices(db: Db, input: PricesInput | null | undefined, now: Date = new Date()): void {
  const example = input?.example === true, week = weekOf(now), rows = checkPrices(input);
  if (sentTip(db, week, example)) throw new UserError('This week’s tip has gone out, so its prices are locked.');
  together(db, () => {
    run(db, 'DELETE FROM prices WHERE week = ? AND example = ?', week, +example);
    const add = db.prepare('INSERT INTO prices (week, example, slot, market, food, price, kg) VALUES (?, ?, ?, ?, ?, ?, ?)');
    for (const r of rows) add.run(week, +example, r.slot, r.market, r.food, r.price, r.kg);
  });
}

export interface TipView {
  kind: rules.TipKind;
  checks: rules.Check[];
  why: string;
  message: string;
  warnings: string[];
  // Who worded the tip: the fixed rules, the AI, or the rules while the AI is still writing.
  writer: 'rules' | 'ai' | 'ai-writing';
}

// The AI tip writer (tip-writer/). Off until HF_TOKEN and HF_MODEL are set.
let writer: WriterSettings | null = writerSettings();
let writeFn: typeof writeTip = writeTip;
export function useWriter(settings: WriterSettings | null, fn: typeof writeTip = writeTip): void { writer = settings; writeFn = fn; wordings.clear(); }
// AI wordings, keyed by the fixed wording they replace. null = the AI failed, so keep the fixed wording.
const wordings = new Map<string, string | null>();
// AI wordings still being written, so each tip is asked for only once.
const writing = new Map<string, Promise<string | null>>();
// For the tests: wait until every AI wording that has started is done.
export const aiDone = () => Promise.all(writing.values());

// The AI's wording if it is ready, null if the AI is off or failed, undefined while it is still writing.
// The wording is kept, so the text a person checks is the text that is sent.
function aiWording(decided: rules.Decided): string | null | undefined {
  if (!writer) return null;
  if (wordings.has(decided.message)) return wordings.get(decided.message);
  if (!writing.has(decided.message)) {
    if (wordings.size > 200) wordings.clear();
    const pending = writeFn({ kind: decided.kind, message: decided.message, why: decided.why }, writer);
    writing.set(decided.message, pending);
    pending.then(text => { wordings.set(decided.message, text); writing.delete(decided.message); });
  }
  return undefined;
}

export interface WeekView {
  week: string;
  rows: PriceRow[];
  lastWeek: Averages;
  lastMonth: Averages;
  tip: TipView | null;
  sentAt: string | null;
}

// Each food's price per kg for every month up to this week, oldest first: what the price model learns from.
function history(db: Db, week: string, example: boolean): Partial<Record<Food, { month: string; perKg: number }[]>> {
  const found = many<{ month: string; food: Food; perKg: number }>(db, `SELECT substr(week, 1, 7) AS month, food, AVG(price / kg) AS perKg
    FROM prices WHERE example = ? AND week <= ? GROUP BY month, food ORDER BY month`, +example, week);
  const out: Partial<Record<Food, { month: string; perKg: number }[]>> = {};
  for (const { month, food, perKg } of found) (out[food] ||= []).push({ month, perKg });
  return out;
}

// Everything known about this week: prices, the two comparisons, and the tip. Last week and last month fill in by themselves.
export function weekView(db: Db, example: boolean, now: Date = new Date()): WeekView {
  const week = weekOf(now), rows = pricesFor(db, week, example);
  const lastWeek = averages(pricesFor(db, weeksBefore(week, 1), example));
  const lastMonth = averages(pricesFor(db, weeksBefore(week, 4), example));
  const sent = sentTip(db, week, example);
  let tip: TipView | null = null;
  if (rows.length) {
    const markets = [0, 1].map(slot => rows.find(r => r.slot === slot)?.market || 'Other market');
    const at = (food: Food, slot: number) => rows.find(r => r.food === food && r.slot === slot) || {};
    const months = history(db, week, example);
    const decided = rules.decideTip(FOODS.map(name => ({ name, a: at(name, 0), b: at(name, 1), last: lastWeek[name], month: lastMonth[name], history: months[name] })), markets, { ...rules.SETTINGS, rates: rateMonths() });
    const ai = sent ? null : aiWording(decided);
    tip = {
      kind: decided.kind, checks: decided.checks, why: decided.why,
      message: sent ? sent.message : rules.fullMessage({ message: ai || decided.message }, longDate(now), example),
      warnings: warnings(rows, lastWeek),
      writer: ai ? 'ai' : ai === undefined ? 'ai-writing' : 'rules'
    };
  }
  return { week, rows, lastWeek, lastMonth, tip, sentAt: sent?.sent_at || null };
}

// The newest tip that has gone out, if it is still fresh. Real tips win over examples.
export function latestTip(db: Db, now: Date = new Date()): Tip | undefined {
  return one<Tip>(db, 'SELECT * FROM tips WHERE sent_at >= ? ORDER BY example, id DESC LIMIT 1', new Date(+now - TIP_LASTS).toISOString());
}

export interface SendOrder { example: boolean; message: unknown; checked: unknown }
export interface SendResult { sent: number; failed: number; problem: string | null }

let sendingNow = false;

// Sends this week's tip to every family that has not had it. Pressing it again only retries the ones that failed.
export async function sendTip(db: Db, whatsapp: Pick<WhatsApp, 'sendTip'>, config: Pick<Config, 'examplesAllowed'>, { example, message, checked }: SendOrder, now: Date = new Date()): Promise<SendResult> {
  if (checked !== true) throw new UserError('A person must check the tip first.');
  if (example && !config.examplesAllowed) throw new UserError('Example prices cannot be sent to real families.');
  const view = weekView(db, example, now);
  if (!view.tip) throw new UserError('Enter and save this week’s prices first.');
  if (view.tip.writer === 'ai-writing') throw new UserError('The AI is still wording the tip. Wait a few seconds, then read it again.');
  if (message !== view.tip.message) throw new UserError('The tip has changed since you checked it. Read it again.');
  if (sendingNow) throw new UserError('The tip is already being sent.');
  const families = many<Family>(db, `SELECT f.* FROM families f WHERE f.phone IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM deliveries d JOIN tips t ON t.id = d.tip_id WHERE d.family_id = f.id AND t.week = ? AND t.example = ? AND d.status != 'failed')`, view.week, +example);
  if (!families.length) throw new UserError(view.sentAt ? 'Every family already has this week’s tip.' : 'No family has joined yet.');

  sendingNow = true;
  try {
    run(db, 'INSERT OR IGNORE INTO tips (week, example, kind, message, why, sent_at) VALUES (?, ?, ?, ?, ?, ?)',
      view.week, +example, view.tip.kind, view.tip.message, view.tip.why, now.toISOString());
    const tip = sentTip(db, view.week, example)!;
    let sent = 0, failed = 0, problem: string | null = null;
    const save = db.prepare('UPDATE deliveries SET status = ?, whatsapp_id = ?, error = ? WHERE tip_id = ? AND family_id = ?');
    for (const { id } of families) {
      // Read again: the family may have replied STOP while the others were being sent.
      const family = one<Family>(db, 'SELECT * FROM families WHERE id = ? AND phone IS NOT NULL', id);
      if (!family?.phone) continue;
      run(db, `INSERT INTO deliveries (tip_id, family_id, status) VALUES (?, ?, 'sending')
        ON CONFLICT (tip_id, family_id) DO UPDATE SET status = 'sending', error = NULL`, tip.id, id);
      try {
        const whatsappId = await whatsapp.sendTip(family.phone, tip.message, family.last_wrote_at);
        save.run('sent', whatsappId || null, null, tip.id, id);
        sent++;
      } catch (error) {
        problem = errorText(error);
        save.run('failed', null, problem, tip.id, id);
        failed++;
      }
    }
    // Nobody got it, so the prices are not locked and the team can fix the problem.
    if (!sent) together(db, () => {
      if (!one(db, "SELECT 1 FROM deliveries WHERE tip_id = ? AND status = 'sent'", tip.id)) run(db, 'DELETE FROM tips WHERE id = ?', tip.id);
    });
    return { sent, failed, problem };
  } finally {
    sendingNow = false;
  }
}

export interface TipResult {
  week: string; kind: string; message: string; sent_at: string;
  sent: number; failed: number; yes: number; no: number; changed: number; error: string | null;
}

// Counts for the team page. It never includes phone numbers.
export function results(db: Db, example: boolean) {
  const families = many<Pick<Family, 'id' | 'joined_at' | 'stopped_at'>>(db, 'SELECT id, joined_at, stopped_at FROM families ORDER BY id');
  const tips = many<TipResult>(db, `SELECT t.week, t.kind, t.message, t.sent_at,
      COUNT(CASE WHEN d.status = 'sent' THEN 1 END) AS sent, COUNT(CASE WHEN d.status = 'failed' THEN 1 END) AS failed,
      COUNT(CASE WHEN d.helped = 1 THEN 1 END) AS yes, COUNT(CASE WHEN d.helped = 0 THEN 1 END) AS no,
      COUNT(CASE WHEN d.changed = 1 THEN 1 END) AS changed, MAX(d.error) AS error
    FROM tips t LEFT JOIN deliveries d ON d.tip_id = t.id WHERE t.example = ? GROUP BY t.id ORDER BY t.id DESC LIMIT 12`, +example);
  return { families: families.map(f => ({ name: `Family ${f.id}`, joined: f.joined_at.slice(0, 10), active: !f.stopped_at })), tips };
}

// Made-up prices for four weeks ago, last week and this week, so the page can be shown before real prices exist.
// Also a made-up year of monthly rice and garri prices before that, so the price model has a history to read.
export function loadExample(db: Db, now: Date = new Date()): void {
  const week = weekOf(now), markets = ['Watt Market', 'Marian Market'];
  const monthsBack = (back: number) => {
    const n = Number(week.slice(0, 4)) * 12 + Number(week.slice(5, 7)) - 1 - back;
    return `${Math.floor(n / 12)}-${String(n % 12 + 1).padStart(2, '0')}-01`;
  };
  const year = Array.from({ length: 13 }, (_, i) => 13 - i).map(back => ({
    month: monthsBack(back),
    rice: back === 1 ? 2250 : Math.round(2150 / 1.02 ** (back - 2)),
    garri: back === 1 ? 930 : Math.round(860 / 1.03 ** (back - 2))
  }));
  const sets: [string, number[][], number[]][] = [
    [weeksBefore(week, 4), [[2250, 930, 1580, 1090, 1270], [2250, 930, 1580, 1090, 1270]], [1, 1, 1, 1, 1]],
    [weeksBefore(week, 1), [[2400, 940, 1600, 1100, 1290], [2400, 940, 1600, 1100, 1290]], [1, 1, 1, 1, 1]],
    [week, [[9800, 3800, 3200, 2200, 1300], [10000, 3880, 3260, 2240, 1340]], [4, 4, 2, 2, 1]]];
  together(db, () => {
    db.exec('DELETE FROM tips WHERE example = 1; DELETE FROM prices WHERE example = 1;');
    const add = db.prepare('INSERT INTO prices (week, example, slot, market, food, price, kg) VALUES (?, 1, ?, ?, ?, ?, ?)');
    for (const [when, bySlot, kg] of sets) bySlot.forEach((list, slot) => list.forEach((price, i) => add.run(when, slot, markets[slot], FOODS[i], price, kg[i])));
    for (const m of year) { add.run(m.month, 0, markets[0], 'Rice', m.rice, 1); add.run(m.month, 0, markets[0], 'Garri', m.garri, 1); }
  });
}
