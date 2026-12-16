// The AI tip writer. It rewords the week's tip with a Hugging Face model, so it reads more naturally.
// The prediction model (model/) still decides WHAT the tip says; this only changes HOW it is worded.
// Turned off until HF_TOKEN and HF_MODEL are set (see README.md in this folder).
// If the AI is off, slow, fails, or its wording breaks a rule below, the fixed wording from model/rules.ts is used.
import fs from 'node:fs';

export interface WriterSettings { token: string; model: string; url: string; timeoutMs: number }
export interface TipFacts { kind: string; message: string; why: string }

const HF_URL = 'https://router.huggingface.co/v1/chat/completions';
const PROMPT = fs.readFileSync(new URL('./prompt.md', import.meta.url), 'utf8');
const MAX_LENGTH = 450;
const BANNED = [/stock\s*up/i, /guarantee/i, /\bwill definitely\b/i, /https?:\/\//i];

// Reads the settings from the environment. null means the AI writer is off.
export function writerSettings(env: Record<string, string | undefined> = process.env): WriterSettings | null {
  const token = (env.HF_TOKEN || '').trim(), model = (env.HF_MODEL || '').trim();
  if (!token || !model) return null;
  return { token, model, url: (env.HF_API_URL || '').trim() || HF_URL, timeoutMs: 20_000 };
}

// Every naira amount, percentage and "N times in 10" in the fixed wording must appear, unchanged, in the AI's wording.
// "N times in 10" may also be written "N times out of 10".
const numbers = (text: string) => text.match(/₦[\d,]+|\d+(?:\.\d+)?%|\d+ times in \d+/g) ?? [];
const kept = (fact: string, text: string) => {
  const times = /^(\d+) times in (\d+)$/.exec(fact);
  return times ? new RegExp(`\\b${times[1]} times (?:in|out of) ${times[2]}\\b`).test(text) : text.includes(fact);
};

// The AI's wording, cleaned, or null if it breaks a rule. Exported for the tests.
export function checkWording(facts: TipFacts, text: unknown): string | null {
  if (typeof text !== 'string') return null;
  const clean = text.trim().replace(/^["'“”]+|["'“”]+$/g, '').trim();
  if (!clean || clean.length > MAX_LENGTH) return null;
  if (BANNED.some(re => re.test(clean))) return null;
  if (numbers(facts.message).some(n => !kept(n, clean))) return null;
  if (facts.kind === 'predict' && !/\b(?:can|could|may|might)(?: still| also)? be wrong/i.test(clean)) return null;
  return clean;
}

// A different style hint each time, so the weekly message never reads like a template.
// It changes only the tone; the facts are still checked by checkWording.
const GREETINGS = ['"Good morning!"', '"Hello!"', '"Hi there!"', 'a warm "How is the family?"', '"Happy <day>!"', 'no greeting: start straight with the tip'];
const ANGLES = [
  'so the family does not have to cut down on meals',
  'so the same money buys enough food for everyone',
  'so the children still eat well this month',
  'so the food money lasts the whole week',
  'so there is less worry at the market',
  'so a little money may be left for other needs, if things are not too tight',
];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const anyOf = <T>(list: T[], random: () => number) => list[Math.floor(random() * list.length)];

export function styleHint(now: Date = new Date(), random: () => number = Math.random): string {
  const day = DAYS[now.getDay()];
  return `Style hint for this week: greeting ${anyOf(GREETINGS, random).replace('<day>', day)}; angle: ${anyOf(ANGLES, random)}; today is ${day}.`;
}

// Asks the AI to reword the tip. Never throws: returns null on any problem.
export async function writeTip(facts: TipFacts, s: WriterSettings, fetchFn: typeof fetch = fetch, hint: string = styleHint()): Promise<string | null> {
  try {
    const res = await fetchFn(s.url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${s.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: s.model, max_tokens: 250, temperature: 0.8,
        messages: [
          { role: 'system', content: PROMPT },
          { role: 'user', content: `Kind of tip: ${facts.kind}\nTip: ${facts.message}\nWhy (for you only, do not quote): ${facts.why}\n${hint}` }
        ]
      }),
      signal: AbortSignal.timeout(s.timeoutMs)
    });
    if (!res.ok) { console.warn(`AI tip writer: Hugging Face answered ${res.status}. Using the fixed wording.`); return null; }
    const body = await res.json() as { choices?: { message?: { content?: unknown } }[] };
    const text = checkWording(facts, body.choices?.[0]?.message?.content);
    if (!text) console.warn('AI tip writer: the wording broke a rule. Using the fixed wording.');
    return text;
  } catch (error) {
    console.warn(`AI tip writer: ${(error as Error).message}. Using the fixed wording.`);
    return null;
  }
}
