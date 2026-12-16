# AI tip writer

The prediction model in `model/` decides **what** each week's tip says (a prediction for garri or rice, a swap, a cheaper market, or a price jump).
This folder lets an AI model from Hugging Face reword that tip so it reads more naturally. It never changes the facts.

It is **off** until you add a key and a model. While it is off, tips use the fixed wording from `model/rules.ts`.

## Turn it on

Add these three lines to `.env` (on your computer), or as environment variables on the host:

```
# Your Hugging Face access token (huggingface.co → Settings → Access Tokens). Keep it secret.
HF_TOKEN=
# The model that writes the tips, for example meta-llama/Llama-3.1-8B-Instruct
HF_MODEL=
# Optional. Leave empty to use Hugging Face's Inference Providers.
# For your own Inference Endpoint, put its chat-completions URL here.
HF_API_URL=
```

Then restart the app. The model must support chat (an "Instruct" or "Chat" model).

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
- If Hugging Face is slow (over 20 seconds), down, or the key is wrong, the fixed wording is used and the app carries on.
- The date line and "Did this help? Reply YES or NO." are always added by the app, not the AI.

## Files

| File | What it is |
|---|---|
| `writer.ts` | Calls Hugging Face, checks the wording, falls back to the fixed wording |
| `prompt.md` | The instruction the AI gets. Edit freely |
| `README.md` | This page |

The stand-in backend uses it in `../src/tips.ts`. The real backend can import `writeTip` and `writerSettings` from `writer.ts` the same way.
