# AI tip writer

The prediction model in `model/` decides **what** each week's tip says (a prediction for garri or rice, a swap, a cheaper market, or a price jump).
This folder has an AI model on [Groq](https://groq.com) write that tip so it reads like a real person. It never changes the facts.

It is **off** until you add a Groq key. While it is off, tips use the fixed wording from `model/rules.ts`.

## Turn it on

1. Sign in at [console.groq.com](https://console.groq.com), open **API Keys** and create a key. Keep it secret.
2. Add it to `.env` (on your computer), or as an environment variable on the host (on Litehost: Worker processes → Environment variables):

```
GROQ_API_KEY=
# Optional. Empty = openai/gpt-oss-20b (fast and cheap). openai/gpt-oss-120b writes a little better.
GROQ_MODEL=
```

3. Restart the app.

GPT-OSS models think before they answer. The writer asks them to think briefly (`reasoning_effort: low`) and leaves the thinking out of the reply, so only the tip comes back.

## Change how it writes

Edit `prompt.md`. It is the instruction the AI gets with every tip. Restart the app after changing it.

**Every week sounds different.** With each tip the AI also gets a style hint, picked at random in `writer.ts` (`styleHint`): a greeting, an angle on why the tip matters to the family (for example "so the family does not have to cut down on meals"), and the day of the week. So families get a fresh, natural message each week, not a template. Add greetings or angles to the lists in `writer.ts` to widen the mix.

## What keeps it safe

- **A person still reads and approves every tip** on the team page before it is sent. The page says when the AI worded it.
- The AI's wording is thrown away, and the fixed wording used instead, if it:
  - drops or changes any price (₦), percentage or "N times in 10" ("N times out of 10" is fine)
  - says "stock up", "guarantee" or "will definitely", or has a link
  - is a prediction that does not say it can be wrong
  - is empty or longer than 450 characters
- If Groq is slow (over 20 seconds), down, or the key is wrong, the fixed wording is used and the app carries on.
- The date line and "Did this help? Reply YES or NO." are always added by the app, not the AI.

## Files

| File | What it is |
|---|---|
| `writer.ts` | Calls Groq, checks the wording, falls back to the fixed wording |
| `prompt.md` | The instruction the AI gets. Edit freely |
| `README.md` | This page |

The stand-in backend uses it in `../src/tips.ts`. The real backend can import `writeTip` and `writerSettings` from `writer.ts` the same way.
