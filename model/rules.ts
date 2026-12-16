// Turns this week's prices into one tip. Change the numbers here, nowhere else.
// Predictions come from the trained neural network in model.json (see train.py and predict.ts), not from a rule.
// It predicts only for foods it is trusted for, and only when it is sure enough now. Each food's bar is in
// model.json (bars): garri 90%, rice 80%. The model must be that sure now, and was right that often before.
// Runs in Node (the backend) and in the browser (the tip page), which loads it as a module.
import trained from './model.json' with { type: 'json' };
import { predictRise, type Model, type MonthPrice, type Prediction } from './predict.ts';

export type { Model, MonthPrice } from './predict.ts';

export interface Settings {
  model: Model | null;
  /** Naira per US dollar for months newer than model.json has, e.g. { '2026-12': 1380 }. Rice needs this month's. */
  rates?: Record<string, number>;
  usualRiceToGarri: number; swapAbove: number; cheaperBy: number; roseBy: number;
}

export const SETTINGS: Settings = {
  model: trained as unknown as Model,
  usualRiceToGarri: 2.2,   // World Bank surveyed prices, South South average, 2017 to 2026
  swapAbove: 0.15,         // swap tip when the ratio is at least 15% above usual
  cheaperBy: 0.10,         // market tip when one market is at least 10% cheaper
  roseBy: 0.10,            // warning when a food rose at least 10% since last week
};

export interface Measured { price?: number; kg?: number }
/** One food this week: prices at the two markets, the average per kg last week and 4 weeks ago,
 *  and its price per kg for each month, oldest first, this month last (the model needs at least this month and last). */
export interface FoodPrices { name: string; a: Measured; b: Measured; last?: number; month?: number; history?: MonthPrice[] }
export interface Check { name: string; hit: boolean; unsure?: boolean; text: string }
export type TipKind = 'predict' | 'swap' | 'market' | 'rise' | 'none' | 'empty';
export interface Row { name: string; a: number | null; b: number | null; last: number | null; month: number | null; history: MonthPrice[]; avg: number | null }
export interface Decided { kind: TipKind; message: string; why: string; checks: Check[]; rows: Row[] }

export const naira = (n: number) => '₦' + Math.round(n).toLocaleString('en-NG');
export const perKg = (e: Measured | undefined) => e && e.price! > 0 && e.kg! > 0 ? e.price! / e.kg! : null;

export function decideTip(foods: FoodPrices[], markets: string[], s: Settings = SETTINGS): Decided {
  const rows: Row[] = foods.map(f => {
    const a = perKg(f.a), b = perKg(f.b), got = [a, b].filter((x): x is number => x !== null);
    return { name: f.name, a, b, last: f.last! > 0 ? f.last! : null, month: f.month! > 0 ? f.month! : null, history: f.history || [], avg: got.length ? got.reduce((x, y) => x + y) / got.length : null };
  });
  if (!rows.some(r => r.avg)) return { kind: 'empty', message: '', why: 'Enter at least one price and its size in kg.', checks: [], rows };
  const find = (n: string) => rows.find(r => r.name === n), rice = find('Rice'), garri = find('Garri'), checks: Check[] = [];

  const pc = (x: number) => Math.floor(x * 100) + '%', months = (n: number) => n === 1 ? '1 month' : `${n} months`;
  const guesses = s.model ? rows.map(r => predictRise(r.history, r.name, s.model, s.rates)).filter((g): g is Prediction => !!g)
    .sort((x, y) => +y.sure - +x.sure || +y.trusted - +x.trusted || y.chance - x.chance) : [];
  const guess = guesses[0], sure = !!guess && guess.sure;
  checks.push({ name: 'Prediction', hit: sure, unsure: !!guess && !sure, text: !s.model ? 'No price model loaded.'
    : !guess ? 'Needs at least two months of prices to predict.'
    : sure ? `The model is ${pc(guess.chance)} sure ${guess.food.toLowerCase()} will cost more in ${months(guess.months)}. It was right ${pc(guess.rate)} of the time before.`
    : guess.needsRate ? `Needs this month's naira-to-dollar rate to predict ${guess.food.toLowerCase()}.`
    : guess.trusted ? `Nothing the model is sure about. Best: ${guess.food.toLowerCase()}, ${pc(guess.chance)} sure. We need ${pc(guess.needs.sure)}.`
    : `The model has not earned trust for these foods yet. ${guess.food} needs ${pc(guess.needs.trust)} right before.` });

  let swap: { save: number; ratio: number } | null = null;
  if (rice?.avg && garri?.avg) {
    const ratio = rice.avg / garri.avg, over = ratio / s.usualRiceToGarri - 1, hit = over >= s.swapAbove - 1e-9;
    checks.push({ name: 'Swap', hit, text: `Rice costs ${ratio.toFixed(1)} times garri. Usual is ${s.usualRiceToGarri}.` });
    if (hit) swap = { save: Math.round((rice.avg - garri.avg) / 50) * 50, ratio };
  } else checks.push({ name: 'Swap', hit: false, text: 'Needs a price for both rice and garri.' });

  const gaps = rows.filter(r => r.a && r.b).map(r => ({ r, low: Math.min(r.a!, r.b!), high: Math.max(r.a!, r.b!), at: markets[r.a! <= r.b! ? 0 : 1] }))
    .map(g => ({ ...g, pct: 1 - g.low / g.high })).sort((x, y) => y.pct - x.pct);
  const gap = gaps[0], gapHit = !!gap && gap.pct >= s.cheaperBy - 1e-9;
  checks.push({ name: 'Cheaper market', hit: gapHit, text: !gap ? 'Needs prices from both markets.' : gap.pct ? `Biggest gap: ${gap.r.name.toLowerCase()}, ${Math.round(gap.pct * 100)}% less at ${gap.at}.` : 'Same prices at both markets.' });

  const rises = rows.filter(r => r.avg && r.last).map(r => ({ r, pct: r.avg! / r.last! - 1 })).sort((x, y) => y.pct - x.pct);
  const rise = rises[0], riseHit = !!rise && rise.pct >= s.roseBy - 1e-9;
  checks.push({ name: 'Sharp rise', hit: riseHit, text: !rise ? 'Needs last week’s prices.' : rise.pct > 0 ? `Biggest rise: ${rise.r.name.toLowerCase()}, up ${Math.round(rise.pct * 100)}% since last week.` : 'Nothing rose since last week.' });

  if (sure) return { kind: 'predict', checks, rows, message: `*${guess.food} will likely cost more in ${months(guess.months)}. If you need it, buy it now.*\nThis is a prediction from our price model. It was right ${Math.floor(guess.rate * 10)} times in 10 before, so it can be wrong.`, why: `Our model is ${pc(guess.chance)} sure, from ${guess.food.toLowerCase()}'s prices over the past months.` };
  if (swap) return { kind: 'swap', checks, rows, message: `Rice is unusually expensive next to garri this week.\n*Swap 1 kg of rice for garri and save about ${naira(swap.save)}.*`, why: `Average per kg: rice ${naira(rice!.avg!)}, garri ${naira(garri!.avg!)}.` };
  if (gapHit) return { kind: 'market', checks, rows, message: `*${gap.r.name} is ${naira(gap.high - gap.low)} less per kg at ${gap.at}.*\nCheck your transport cost before you go.`, why: `${gap.r.name} per kg: ${markets[0]} ${naira(gap.r.a!)}, ${markets[1]} ${naira(gap.r.b!)}.` };
  if (riseHit) return { kind: 'rise', checks, rows, message: `*${rise.r.name} prices jumped this week. Buy only what you need.*`, why: `${rise.r.name} per kg: ${naira(rise.r.last!)} last week, ${naira(rise.r.avg!)} now.` };
  return { kind: 'none', checks, rows, message: 'No big changes this week. *Buy as normal.*', why: 'No rule was met, so there is no tip.' };
}

export function fullMessage(tip: { message: string }, date: string, example: boolean): string {
  return `*Food tip, ${date}${example ? ' (example prices)' : ''}*\n${tip.message}\nDid this help? Reply YES or NO.`;
}
