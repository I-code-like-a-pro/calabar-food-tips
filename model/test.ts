// Run: npm test (or: node model/test.ts)
import assert from 'node:assert';
import { decideTip, fullMessage, SETTINGS, type FoodPrices, type Model, type MonthPrice, type Settings } from './rules.ts';
import * as predict from './predict.ts';
import * as rates from './rates.ts';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const M = ['Watt Market', 'Marian Market'];
const food = (name: string, ap: number, ak: number, bp?: number, bk?: number, last?: number): FoodPrices => ({ name, a: { price: ap, kg: ak }, b: { price: bp, kg: bk }, last });
const rest = [food('Beans', 3200, 2, 3260, 2, 1600), food('Yam', 2200, 2, 2240, 2, 1100), food('Onions', 1300, 1, 1340, 1, 1290)];
let t = decideTip([food('Rice', 9800, 4, 10000, 4, 2400), food('Garri', 3800, 4, 3880, 4, 940), ...rest], M);
assert.equal(t.kind, 'swap'); assert.match(t.message, /save about ₦1,500/);
t = decideTip([food('Rice', 8400, 4, 8480, 4, 2100), food('Garri', 3800, 4, 3880, 4, 940), ...rest], M); assert.equal(t.kind, 'none');
t = decideTip([food('Rice', 8400, 4, 8480, 4, 2100), food('Garri', 3800, 4, 3200, 4, 940), ...rest], M); assert.equal(t.kind, 'market'); assert.match(t.message, /Garri is ₦150 less per kg at Marian/);
t = decideTip([food('Rice', 8400, 4, 8480, 4, 2100), food('Garri', 3800, 4, 3880, 4, 940), ...rest.slice(0, 2), food('Onions', 1500, 1, 1540, 1, 1290)], M); assert.equal(t.kind, 'rise');
t = decideTip([food('Rice', 2264, 1, 0, 0, 0), food('Garri', 944, 1, 0, 0, 0)], M); assert.equal(t.kind, 'none', 'May 2026 regional prices must stay silent');
assert.equal(decideTip([food('Rice', 253, 1), food('Garri', 100, 1)].map(f => ({ ...f, b: {} })), M).kind, 'swap', 'exactly 15% counts');
assert.equal(decideTip([food('Rice', 252, 1), food('Garri', 100, 1)].map(f => ({ ...f, b: {} })), M).kind, 'none');
assert.equal(decideTip([food('Rice', 9800, 0, 0, 0)], M).kind, 'empty', 'a price without a size is ignored');
assert.match(fullMessage({ message: 'x' }, '14 December 2026', true), /example prices/); 
// Predictions come from the trained neural network. A tiny stand-in network lets each case be tested exactly:
// with no hidden signal, its chance is the logistic of `bias`. bias 2 means 88% sure, bias 0 means 50%.
const real = SETTINGS.model!;
// It uses the general 80% bar unless a test gives it each food's own bar.
const fake = (bias: number, record: Model['record'] = { garri: { right: 12, tries: 14 } }, bars: Model['bars'] = {}): Model => ({ ...real, record, bars,
  scaler: { mean: real.scaler.mean.map(() => 0), scale: real.scaler.scale.map(() => 1) },
  networks: [[{ weights: real.scaler.mean.map(() => [0]), bias: [0] }, { weights: [[0]], bias: [bias] }]] });
const months = (list: [string, number][]): MonthPrice[] => list.map(([month, perKg]) => ({ month, perKg }));
const garriHistory = months([['2026-10', 900], ['2026-11', 930], ['2026-12', 960]]);
const week = (history: MonthPrice[], extra = {}): FoodPrices[] => [food('Rice', 9800, 4, 10000, 4, 2400), { ...food('Garri', 3800, 4, 3880, 4, 940), history, ...extra }, ...rest];
const using = (model: Model | null): Settings => ({ ...SETTINGS, model });
t = decideTip(week(garriHistory), M, using(fake(2))); assert.equal(t.kind, 'predict', 'trusted food, 88% sure');
assert.match(t.message, /Garri will likely cost more in 3 months/); assert.match(t.message, /right 8 times in 10/); assert.doesNotMatch(t.message, /stock up/i);
t = decideTip(week(garriHistory), M, using(fake(0))); assert.equal(t.kind, 'swap', 'only 50% sure falls back to the swap'); assert.match(t.checks[0].text, /Nothing the model is sure about.*50%.*need 80%/);
t = decideTip(week(garriHistory), M, using(fake(2, { garri: { right: 7, tries: 10 } }))); assert.equal(t.kind, 'swap', 'right 70% before is not trusted'); assert.match(t.checks[0].text, /not earned trust/);
t = decideTip(week(garriHistory), M, using(fake(2, { garri: { right: 8, tries: 10 } }))); assert.equal(t.kind, 'predict', 'exactly 80% before is enough');
t = decideTip(week(garriHistory), M, using(fake(2, { garri: { right: 9, tries: 9 } }))); assert.equal(t.kind, 'swap', 'too few tries is not trusted');
t = decideTip(week(months([['2026-12', 960]])), M, using(fake(2))); assert.equal(t.kind, 'swap', 'one month of prices is not enough'); assert.match(t.checks[0].text, /two months/);
t = decideTip(week(months([['2026-10', 900], ['2026-12', 960]])), M, using(fake(2))); assert.equal(t.kind, 'swap', 'last month missing');
t = decideTip(week(garriHistory), M, using(null)); assert.equal(t.kind, 'swap'); assert.match(t.checks[0].text, /No price model/);
t = decideTip([{ ...food('Plantain', 900, 1), history: garriHistory }], M, using(fake(2, { plantain: { right: 10, tries: 10 } }))); assert.notEqual(t.kind, 'predict', 'a food the model never learned');
// Each food's own bar: garri needs 90% (agreed 16 December 2026), rice 80%.
const garri90 = (bias: number, record = { garri: { right: 19, tries: 20 } }) => fake(bias, record, { garri: 0.9, rice: 0.8 });
t = decideTip(week(garriHistory), M, using(garri90(2))); assert.equal(t.kind, 'swap', 'garri 88% sure is under its 90% bar'); assert.match(t.checks[0].text, /88% sure. We need 90%/);
t = decideTip(week(garriHistory), M, using(garri90(2.5))); assert.equal(t.kind, 'predict', 'garri 92% sure, right 95% before');
t = decideTip(week(garriHistory), M, using(garri90(2.5, { garri: { right: 17, tries: 20 } }))); assert.equal(t.kind, 'swap', 'right 85% before is not enough for garri');
assert.match(t.checks[0].text, /Garri needs 90% right before/);
t = decideTip(week(garriHistory), M, using(garri90(2.5, { garri: { right: 18, tries: 20 } }))); assert.equal(t.kind, 'predict', 'exactly 90% before is enough for garri');
assert.deepEqual(real.bars, { garri: 0.9, rice: 0.8 }, 'the trained model carries the agreed bars');
assert.deepEqual(real.foods, ['rice', 'garri'], 'the model learns rice and garri only');

// The real trained model: TypeScript gives the same answers as Python did when it was trained.
for (const c of real.checks) assert.ok(Math.abs(predict.chanceFromFeatures(c.features, real) - c.chance) < 1e-9, 'predict.ts matches train.py');
for (const c of real.featureChecks) assert.deepEqual(predict.features(c.history, c.food, real.foods)!.map(x => +x.toFixed(12)), c.features.map(x => +x.toFixed(12)), 'features match train.py');
// The rate version, used for rice: TypeScript matches Python too.
const rateVersion = real.rate!;
assert.deepEqual(rateVersion.foods, ['rice'], 'only rice uses the naira-to-dollar rate');
for (const c of rateVersion.checks) assert.ok(Math.abs(predict.chanceFromFeatures(c.features, rateVersion) - c.chance) < 1e-9, 'rate version: predict.ts matches train.py');
for (const c of rateVersion.featureChecks) assert.deepEqual(predict.features(c.history, c.food, real.foods, rateVersion.nairaPerDollar)!.map(x => +x.toFixed(12)), c.features.map(x => +x.toFixed(12)), 'rate features match train.py');
{
  const lastRate = Object.keys(rateVersion.nairaPerDollar).sort().pop()!, [y, m] = lastRate.split('-').map(Number);
  const next = `${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, '0')}`;
  const riceUpTo = (end: string) => months([[lastRate, 2000], [end, 2100]]); // the price's last month is one past the last known rate
  const before = months([['2026-01', 1900], ['2026-02', 1950]]);
  const noRate = predict.predictRise(riceUpTo(next), 'Rice', real)!;
  assert.equal(noRate.needsRate, true, "rice without this month's rate is not predicted"); assert.equal(noRate.sure, false);
  const withRate = predict.predictRise(riceUpTo(next), 'Rice', real, { [next]: rateVersion.nairaPerDollar[lastRate] * 1.05 })!;
  assert.notEqual(withRate.needsRate, true, 'a newer rate passed in is used'); assert.ok(withRate.chance > 0 && withRate.chance < 1);
  assert.notEqual(predict.predictRise(before, 'Rice', real)!.needsRate, true, 'months the model has rates for need nothing more');
  assert.notEqual(predict.predictRise(riceUpTo(next), 'Garri', real)!.needsRate, true, 'garri does not use the rate');
  t = decideTip([{ ...food('Rice', 2100, 1), history: riceUpTo(next) }], M, using({ ...real, record: { rice: { right: 9, tries: 10 } } }));
  assert.notEqual(t.kind, 'predict'); assert.match(t.checks[0].text, /naira-to-dollar rate to predict rice/);
}

// The exchange-rate feed (model/rates.ts), with a pretend CBN, so no test goes online.
{
  const cbnDay = (date: string, rate: string | number) => ({ ratedate: date, weightedAvgRate: String(rate), closingrate: '0' });
  const answer = (rows: unknown, status = 200) => (async () => new Response(JSON.stringify(rows), { status })) as typeof fetch;
  const days = rates.parseCbn([cbnDay('December-15-2026', '1398.6756'), cbnDay('December-1-2026', 1380), cbnDay('November-28-2026', 1370), cbnDay('Nope-1-2026', 1), cbnDay('December-2-2026', 'oops'), cbnDay('December-3-2026', 5)]);
  assert.deepEqual(days, { '2026-12-15': 1398.6756, '2026-12-01': 1380, '2026-11-28': 1370 }, 'CBN dates become YYYY-MM-DD; bad rows are skipped');
  assert.throws(() => rates.parseCbn({ error: 'busy' }), /not send a list/); assert.throws(() => rates.parseCbn([cbnDay('December-1-2026', 0)]), /no usable/);
  assert.deepEqual(rates.monthlyAverages(days), { '2026-11': 1370, '2026-12': (1398.6756 + 1380) / 2 }, 'a month is the average of its days');

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cort-rates-')), file = path.join(dir, 'rates.json');
  try {
    const book = new rates.RateBook(file);
    assert.equal(book.status().month, null, 'no rates before the first check');
    await book.refresh(answer([cbnDay('November-30-2026', 1360), cbnDay('December-1-2026', 1380)]), new Date('2026-12-02T08:00:00Z'));
    await book.refresh(answer([cbnDay('December-2-2026', 1400)]), new Date('2026-12-02T14:00:00Z'));
    assert.deepEqual(book.months(), { '2026-11': 1360, '2026-12': 1390 }, 'new days add to the days already known');
    const failed = await book.refresh(answer({ message: 'down' }, 503));
    assert.match(failed.problem!, /CBN answered 503/); assert.equal(failed.month, '2026-12', 'a failed check keeps the rates');
    const reopened = new rates.RateBook(file);
    assert.deepEqual(reopened.months(), book.months(), 'the rates survive a restart');
    assert.deepEqual(reopened.status(), { month: '2026-12', nairaPerDollar: 1390, lastDay: '2026-12-02', checkedAt: '2026-12-02T14:00:00.000Z', problem: null }, 'a failed check does not change when the CBN last answered');

    // End to end: rice that needed this month's rate is predicted once the feed has it.
    const lastRate = Object.keys(real.rate!.nairaPerDollar).sort().pop()!, [y, m] = lastRate.split('-').map(Number);
    const next = `${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, '0')}`;
    const fed = new rates.RateBook();
    await fed.refresh(answer([cbnDay(`${new Date(next + '-01').toLocaleString('en-US', { month: 'long', timeZone: 'UTC' })}-1-${next.slice(0, 4)}`, 1400)]));
    const rice = months([[lastRate, 2000], [next, 2100]]);
    assert.equal(predict.predictRise(rice, 'Rice', real)!.needsRate, true);
    assert.notEqual(predict.predictRise(rice, 'Rice', real, fed.months())!.needsRate, true, 'the feed gives rice its rate');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
for (const f of ['rice', 'beans']) if (!real.trusted.includes(f)) {
  const rising = months([['2025-12', 500], ['2026-06', 700], ['2026-09', 800], ['2026-10', 850], ['2026-11', 900], ['2026-12', 1000]]);
  assert.notEqual(predict.predictRise(rising, f, real)?.sure, true, `${f} is not trusted, so it is never predicted`);
}
console.log('all checks passed');
