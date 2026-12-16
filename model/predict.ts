// Runs Cort's trained price model (model.json, made by train.py) in TypeScript, so the bot and backend need no Python.
// features() must match train.py's features() exactly. model/test.ts checks that both give the same chance.

/** One month's average price per kg, e.g. { month: '2026-11', perKg: 950 }. */
export interface MonthPrice { month: string; perKg: number }

/** One trained network: its layers, input first. Hidden layers use ReLU, the output a logistic. */
export type Network = { weights: number[][]; bias: number[] }[];

/** A version of the model: how to scale its inputs, and its networks, whose answers are averaged. */
export interface Version {
  scaler: { mean: number[]; scale: number[] };
  networks: Network[];
  checks: { features: number[]; chance: number }[];
}

/** model.json, made by train.py. */
export interface Model extends Version {
  monthsAhead: number; sure: number; trust: number; minTries: number; foods: string[]; trusted: string[];
  /** Each food's own bar, e.g. { garri: 0.9, rice: 0.8 }: at least this sure now, and right at least this often before.
   *  A food without one uses sure and trust. */
  bars?: Record<string, number>;
  record: Record<string, { right: number; tries: number }>;
  featureChecks: { food: string; features: number[]; history: MonthPrice[] }[];
  /** The version that also sees the naira-to-dollar rate, used for rate.foods (rice). */
  rate?: Version & {
    foods: string[];
    nairaPerDollar: Record<string, number>;
    featureChecks: { food: string; features: number[]; history: MonthPrice[] }[];
  };
}

/** What the model says about one food. */
export interface Prediction {
  food: string; chance: number; months: number; rate: number;
  record: { right: number; tries: number }; trusted: boolean; sure: boolean;
  /** This food's bar: how sure the model must be now, and how often it must have been right before. */
  needs: { sure: number; trust: number };
  /** True when rice could not be predicted because this month's naira-to-dollar rate is missing. */
  needsRate?: boolean;
}

const monthNumber = (text: string) => Number(text.slice(0, 4)) * 12 + Number(text.slice(5, 7)) - 1;

// The months that have a usable value, as month numbers.
function byMonth(entries: [string, unknown][]): Map<number, number> {
  const p = new Map<number, number>();
  for (const [month, value] of entries) if (Number(value) > 0 && /^\d{4}-\d{2}/.test(month)) p.set(monthNumber(month), Number(value));
  return p;
}

const pricesOf = (history: MonthPrice[] | undefined) => byMonth((history || []).filter(Boolean).map(h => [h.month, h.perKg]));

/**
 * What the network sees. history: this food's price per kg, one entry per month; the last month is "now".
 * Returns null when last month's price is missing too, as in training.
 * rates (only for the rate version): naira per US dollar by month, e.g. { '2026-11': 1370 }.
 */
export function features(history: MonthPrice[] | undefined, food: string, foods: string[], rates?: Record<string, number>): number[] | null {
  const p = pricesOf(history);
  if (!p.size) return null;
  const t = Math.max(...p.keys());
  if (!p.has(t - 1)) return null;
  const change = (a: number, b: number) => p.has(a) && p.has(b) ? Math.log(p.get(b)! / p.get(a)!) : null;
  const f: number[] = [];
  for (const k of [1, 2, 3, 6, 12]) {
    const x = change(t - k, t);
    f.push(x === null ? 0 : Math.max(-1, Math.min(1, x)), x === null ? 1 : 0);
  }
  const moves = [0, 1, 2, 3, 4, 5].map(i => change(t - i - 1, t - i)).filter((x): x is number => x !== null);
  if (moves.length >= 3) {
    const mean = moves.reduce((a, b) => a + b) / moves.length;
    f.push(Math.sqrt(moves.reduce((a, b) => a + (b - mean) ** 2, 0) / moves.length));
  } else f.push(0);
  const following = (t + 1) % 12;
  f.push(Math.sin(2 * Math.PI * following / 12), Math.cos(2 * Math.PI * following / 12));
  for (const x of foods) f.push(food.toLowerCase() === x ? 1 : 0);
  if (rates) {
    const r = byMonth(Object.entries(rates));
    for (const k of [1, 3, 6, 12]) {
      const x = r.has(t - k) && r.has(t) ? Math.log(r.get(t)! / r.get(t - k)!) : null;
      f.push(x === null ? 0 : Math.max(-1, Math.min(1, x)), x === null ? 1 : 0);
    }
  }
  return f;
}

/** The chance (0 to 1) that the price is at least 1% higher model.monthsAhead months later. */
export function chanceFromFeatures(f: number[], version: Version): number {
  const x = f.map((v, i) => (v - version.scaler.mean[i]) / version.scaler.scale[i]);
  const each = version.networks.map(layers => {
    let a = x;
    layers.forEach((layer, n) => {
      const out = layer.bias.map((b, j) => a.reduce((sum, v, i) => sum + v * layer.weights[i][j], b));
      a = n < layers.length - 1 ? out.map(v => Math.max(0, v)) : out.map(v => 1 / (1 + Math.exp(-v)));
    });
    return a[0];
  });
  return each.reduce((a, b) => a + b) / each.length;
}

/**
 * Should we predict a rise for this food? Only if the model is sure enough now, and was right often enough before.
 * Foods in model.rate.foods (rice) use the version that also sees the naira-to-dollar rate. It needs the rate for the
 * price's last month: model.json has the rates it was trained with, and newerRates ({ '2026-12': 1380 }) adds later ones.
 */
export function predictRise(history: MonthPrice[] | undefined, food: string, model: Model | null, newerRates?: Record<string, number>): Prediction | null {
  const key = food.toLowerCase();
  if (!model || !model.foods.includes(key)) return null;
  const version = model.rate && model.rate.foods.includes(key) ? model.rate : null;
  const rates = version ? { ...version.nairaPerDollar, ...(newerRates || {}) } : undefined;
  const f = features(history, key, model.foods, rates);
  if (!f) return null;
  const record = model.record[key] || { right: 0, tries: 0 };
  const rate = record.tries ? record.right / record.tries : 0;
  const bar = model.bars?.[key], needs = { sure: bar ?? model.sure, trust: bar ?? model.trust };
  const trusted = record.tries >= model.minTries && rate >= needs.trust;
  const result = { food, months: model.monthsAhead, rate, record, trusted, needs };
  if (rates && !byMonth(Object.entries(rates)).has(Math.max(...pricesOf(history).keys())))
    return { ...result, chance: 0, sure: false, needsRate: true }; // rather than guess without this month's rate
  const chance = chanceFromFeatures(f, version || model);
  return { ...result, chance, sure: trusted && chance >= needs.sure };
}
