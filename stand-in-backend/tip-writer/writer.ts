// The AI tip writer. It rewords the week's tip with a Hugging Face model, so it reads more naturally.
// The prediction model (model/) still decides WHAT the tip says; this only changes HOW it is worded.
// Turned off until HF_TOKEN and HF_MODEL are set (see README.md in this folder).
// If the AI is off, slow, fails, or its wording breaks a rule below, the fixed wording from model/rules.ts is used.
import fs from 'node:fs';

export interface WriterSettings { token: string; model: string; url: string; timeoutMs: number }
export interface TipFacts { kind: string; message: string; why: string }

const HF_URL = 'https://router.huggingface.co/v1/chat/completions';
const PROMPT = fs.readFileSync(new URL('./prompt.md', import.meta.url), 'utf8');
const MAX_LENGTH = 400;
const BANNED = [/stock\s*up/i, /guarantee/i, /\bwill definitely\b/i, /https?:\/\//i];

// Reads the settings from the environment. null means the AI writer is off.
export function writerSettings(env: Record<string, string | undefined> = process.env): WriterSettings | null {
  const token = (env.HF_TOKEN || '').trim(), model = (env.HF_MODEL || '').trim();
  if (!token || !model) return null;
  return { token, model, url: (env.HF_API_URL || '').trim() || HF_URL, timeoutMs: 20_000 };
}

// Every naira amount, percentage and "N times in 10" in the fixed wording must appear, unchanged, in the AI's wording.
const numbers = (text: string) => text.match(/₦[\d,]+|\d+(?:\.\d+)?%|\d+ times in \d+/g) ?? [];

// The AI's wording, cleaned, or null if it breaks a rule. Exported for the tests.
export function checkWording(facts: TipFacts, text: unknown): string | null {
  if (typeof text !== 'string') return null;
  const clean = text.trim().replace(/^["'“”]+|["'“”]+$/g, '').trim();
  if (!clean || clean.length > MAX_LENGTH) return null;
  if (BANNED.some(re => re.test(clean))) return null;
  if (numbers(facts.message).some(n => !clean.includes(n))) return null;
  if (facts.kind === 'predict' && !/can be wrong|could be wrong|may be wrong/i.test(clean)) return null;
  return clean;
}

// Asks the AI to reword the tip. Never throws: returns null on any problem.
export async function writeTip(facts: TipFacts, s: WriterSettings, fetchFn: typeof fetch = fetch): Promise<string | null> {
  try {
    const res = await fetchFn(s.url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${s.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: s.model, max_tokens: 200, temperature: 0.3,
        messages: [
          { role: 'system', content: PROMPT },
          { role: 'user', content: `Kind of tip: ${facts.kind}\nTip: ${facts.message}\nWhy (for you only, do not quote): ${facts.why}` }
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
