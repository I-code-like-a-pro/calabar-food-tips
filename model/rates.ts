// The naira-to-dollar exchange rate, which rice's version of the price model needs every month.
//
// Source: the Central Bank of Nigeria's official dollar market (NFEM), one weighted-average rate per working day.
// Its monthly averages are within 0.25% of the World Bank figures the model was trained on (checked for
// December 2024 to August 2026), so the model sees the same kind of number it learned from.
//
// The CBN only shows about the last two years, so every day fetched is kept in a file and the history grows.
// The backend runs this, not the bot. Use: const book = new RateBook('data/ngn-usd-daily.json'); book.start();
//      decideTip(foods, markets, { ...SETTINGS, rates: book.months() })
import fs from 'node:fs';
import path from 'node:path';

export const CBN_URL = 'https://www.cbn.gov.ng/api/GetAllNFEM_Rates';
const HOUR = 60 * 60 * 1000;

// Naira per US dollar, by day ('2026-12-15') or by month ('2026-12').
export type Rates = Record<string, number>;

export interface RateStatus {
  month: string | null;          // the newest month with a rate
  nairaPerDollar: number | null; // that month's average so far
  lastDay: string | null;        // the newest day the CBN gave
  checkedAt: string | null;      // when the CBN last answered
  problem: string | null;        // why the last check failed, if it did
}

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
// Anything outside this is a typing mistake at the source, not a rate.
const PLAUSIBLE = (rate: number) => rate >= 100 && rate <= 100000;

// The CBN's answer, as days. It writes dates like "December-15-2026" and numbers as text.
export function parseCbn(body: unknown): Rates {
  if (!Array.isArray(body)) throw new Error('The CBN did not send a list of rates.');
  const days: Rates = {};
  for (const row of body) {
    const date = /^([A-Za-z]+)-(\d{1,2})-(\d{4})$/.exec(String(row?.ratedate ?? '').trim());
    const month = date ? MONTHS.indexOf(date[1].toLowerCase()) : -1;
    const rate = Number(row?.weightedAvgRate);
    if (!date || month < 0 || !PLAUSIBLE(rate)) continue;
    days[`${date[3]}-${String(month + 1).padStart(2, '0')}-${date[2].padStart(2, '0')}`] = rate;
  }
  if (!Object.keys(days).length) throw new Error('The CBN sent no usable dollar rates.');
  return days;
}

// Each month's average of its working days, as the World Bank figures are. The current month is its average so far.
export function monthlyAverages(days: Rates): Rates {
  const sums: Record<string, [number, number]> = {};
  for (const [day, rate] of Object.entries(days)) {
    const sum = sums[day.slice(0, 7)] ||= [0, 0];
    sum[0] += rate; sum[1]++;
  }
  return Object.fromEntries(Object.entries(sums).sort().map(([month, [total, count]]) => [month, total / count]));
}

export async function fetchCbn(fetchFn: typeof fetch = fetch, timeoutMs = 2 * 60 * 1000): Promise<Rates> {
  const response = await fetchFn(CBN_URL, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(timeoutMs) });
  if (!response.ok) throw new Error(`The CBN answered ${response.status}.`);
  return parseCbn(await response.json());
}

// Every daily rate fetched so far, saved to a file so it survives restarts. With no file, it only keeps them in memory.
export class RateBook {
  #file: string | null;
  #days: Rates = {};
  #checkedAt: string | null = null;
  #problem: string | null = null;

  constructor(file: string | null = null) {
    this.#file = file;
    if (!file || !fs.existsSync(file)) return;
    try {
      const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
      for (const [day, rate] of Object.entries(saved.days || {})) if (/^\d{4}-\d{2}-\d{2}$/.test(day) && PLAUSIBLE(Number(rate))) this.#days[day] = Number(rate);
      this.#checkedAt = typeof saved.checkedAt === 'string' ? saved.checkedAt : null;
    } catch {
      this.#problem = 'The saved rates could not be read, so they will be fetched again.';
    }
  }

  // Monthly averages: pass these to the tip rules as settings.rates.
  months(): Rates {
    return monthlyAverages(this.#days);
  }

  status(): RateStatus {
    const months = Object.entries(this.months()), last = months.at(-1);
    return {
      month: last?.[0] ?? null, nairaPerDollar: last ? Math.round(last[1] * 100) / 100 : null,
      lastDay: Object.keys(this.#days).sort().at(-1) ?? null, checkedAt: this.#checkedAt, problem: this.#problem
    };
  }

  // Asks the CBN for its rates and adds any new days. A failed check keeps every rate already known.
  async refresh(fetchFn: typeof fetch = fetch, now: Date = new Date()): Promise<RateStatus> {
    try {
      Object.assign(this.#days, await fetchCbn(fetchFn));
      this.#checkedAt = now.toISOString();
      this.#problem = null;
      this.#save();
    } catch (error) {
      this.#problem = `Could not get the exchange rate from the CBN: ${error instanceof Error ? error.message : error}`;
    }
    return this.status();
  }

  // Checks now, then every few hours. Returns a function that stops it.
  start(everyHours = 6, fetchFn: typeof fetch = fetch): () => void {
    const check = () => this.refresh(fetchFn).then(s => s.problem && console.error(s.problem));
    check();
    const timer = setInterval(check, everyHours * HOUR);
    timer.unref();
    return () => clearInterval(timer);
  }

  #save(): void {
    if (!this.#file) return;
    fs.mkdirSync(path.dirname(this.#file), { recursive: true });
    const days = Object.fromEntries(Object.entries(this.#days).sort());
    // Write to a new file, then swap it in, so a crash never leaves half a file.
    fs.writeFileSync(this.#file + '.new', JSON.stringify({ source: CBN_URL, checkedAt: this.#checkedAt, days }, null, 1));
    fs.renameSync(this.#file + '.new', this.#file);
  }
}

// npm run rates: fetches the rates now and shows the latest months.
if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  const book = new RateBook(path.join(import.meta.dirname, '..', 'data', 'ngn-usd-daily.json'));
  const status = await book.refresh();
  if (status.problem) { console.error(status.problem); process.exitCode = 1; }
  for (const [month, rate] of Object.entries(book.months()).slice(-6)) console.log(`${month}  ₦${rate.toFixed(2)} per dollar`);
  if (status.lastDay) console.log(`Newest day: ${status.lastDay}. Saved in data/ngn-usd-daily.json.`);
}
