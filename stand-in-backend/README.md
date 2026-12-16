# Building Cort's backend

This folder is a **temporary stand-in** for Cort's real backend. It works, it is tested, and the bot uses it until the
real backend is ready. Use it as your working example. This page tells you which files matter, so you don't have to
read the whole codebase.

The full spec is [BACKEND-CONTRACT.md](../BACKEND-CONTRACT.md). Read that next.

## What the backend does

| The backend owns | The bot only |
|---|---|
| Families: who joined, who left | Sends and receives WhatsApp messages |
| Weekly prices from two Calabar markets (Watt and Marian) | Asks the backend what to reply |
| Making the tip, and a person approving it | Sends a tip when the backend asks |
| Sending the tip to every family, through the bot | |
| YES / NO answers and the counts | |
| The team page (prices, tip, Send button, results) | |
| The naira-to-dollar rate feed from the Central Bank of Nigeria | |
| Demo bookings from the website's form | |

The bot keeps nothing about families. Don't put any of this in `bot/`.

## How the bot and backend talk

The bot calls `POST <BACKEND_URL>/bot/<name>` with `Authorization: Bearer <BACKEND_KEY>`. Six calls:

| Call | In one line |
|---|---|
| `seen` | Every message: is this family joined? If yes, note the time. If no, save nothing. |
| `join` | Family sent JOIN: add them. |
| `stop` | Family sent STOP: **delete their number** and any message IDs. |
| `latest-tip` | Family sent TIP: the newest tip from the last 8 days, or null. |
| `answer` | Family sent YES, NO, 1 or 2: save it against their newest tip. |
| `failed` | WhatsApp could not deliver a message (Meta only): mark it failed. |

To send a tip, the backend calls the bot: `POST <bot>/send` with `Authorization: Bearer <BOT_KEY>` and
`{"to", "text", "lastWroteAt"}`, **one family at a time**, waiting for each answer. `200` means sent, `502` means try
again later. Bodies and answers are in BACKEND-CONTRACT.md, sections 1 and 2.

## How to make a tip

No Python needed. Node 22.18+ runs the `.ts` files directly.

```ts
import { decideTip, fullMessage, SETTINGS } from '../model/rules.ts';
import { RateBook } from '../model/rates.ts';

const book = new RateBook('data/ngn-usd-daily.json');
book.start(); // fetches the CBN rate now, then every 6 hours; keeps every day in the file

const tip = decideTip(foods, ['Watt Market', 'Marian Market'], { ...SETTINGS, rates: book.months() });
const text = fullMessage(tip, '16 December 2026', false); // true = label as example prices
```

- `foods` is one entry per food: prices at both markets, last week's and 4 weeks ago's average per kg, and the
  price per kg for every month, oldest first. The example is in BACKEND-CONTRACT.md, section 3. **Keep every
  month's prices**: the model reads up to 13 months.
- The model predicts **garri** (when 90% sure) and **rice** (when 80% sure) only. Rice also needs this month's
  exchange rate; without it, rice gets no prediction and everything else carries on.
- All other foods, and weeks with no sure prediction, get a swap, cheaper-market or sharp-rise tip instead.
- `tip.why` and `tip.checks` are for the team page. Never send them.
- `book.status()` gives the latest rate, or the problem, for the team page.

**AI wording (optional):** `tip-writer/` writes the tip with a model on Groq once `GROQ_API_KEY` is set. It keeps every price and falls back to the fixed wording on any problem. See [tip-writer/README.md](tip-writer/README.md).

`src/tips.ts` shows all of it: saving prices, filling in history, catching typing mistakes, approval, sending with retries.

## Files you need

| File | What it is |
|---|---|
| `src/standin.ts` | The six contract calls, in about 60 lines. Copy its answers. |
| `src/start.ts` | Routes: the six `/bot/...` calls, the team page API (`/api/...`), the demo form (`/api/book-demo`), and starting the rate feed |
| `src/tips.ts` | Weekly prices, monthly history, the tip, approval, sending with retries, counts |
| `src/bookings.ts` | Demo bookings: checks the phone number, sends the welcome message and this week's tip straight away, and adds them to the weekly tips. `DEMO_PHONES` numbers can book again and again |
| `tip-writer/` | The optional AI tip writer: your Groq key goes in `.env`, the instruction in `prompt.md` |
| `src/db.ts` | The SQLite tables. A good start for your own schema |
| `public/team.html`, `public/team.ts` | The team page |
| `test/stand-in.test.ts` | The tests. "The contract over HTTP" shows every answer your backend must give |
| `../model/rules.ts` | `decideTip` and `fullMessage`: the one place tips are decided |
| `../model/rates.ts` | `RateBook`: the CBN exchange-rate feed |
| `../model/predict.ts`, `../model/model.json` | The neural network, run in TypeScript. You call it through `rules.ts` |
| `../bot/src/backend.ts` | The bot's side of the contract: the `Backend` type and the HTTP client |
| `../.env.example` | Every setting, explained |

**You can ignore:** `website/`, `website-demo/`, `tip-page/`, `model/train.py`, `model/prediction-test/`,
and the rest of `bot/src/` (WhatsApp, Baileys, the test phone).

## Run and test

```
npm install
npm start          # test mode: pretend WhatsApp, this stand-in as the backend
npm test
npm run typecheck
```

- Team page: http://localhost:3000. Test phone: http://localhost:3000/phone.
- **Try your backend against the stand-in:** set `BACKEND_KEY` and leave `BACKEND_URL` empty. The stand-in then
  answers the six calls at `http://localhost:3000/bot/...`, so you can compare answers.
- **Switch the bot to your backend:** set `BACKEND_URL`, `BACKEND_KEY` and `BOT_KEY` in `.env` (copy `.env.example`).
  Then delete this folder and the lines marked "stand-in" in `bot/src/main.ts`.
- The stand-in's tests are also a contract check: if your backend gives the same answers, the bot will work with it.

## Rules that matter

- **A person reads and approves every tip** before it goes out. Send exactly the text they approved.
- **Never mix example prices with real ones.** Example tips are labelled and never go to real families.
- **STOP deletes the family's number.** Counts without the number can stay.
- **Never show phone numbers** on the team page or in logs. Show "Family 1", "Family 2".
- **Keep `.env` and `data/` private.** Never upload them, and share keys privately, never on GitHub or in a group chat.
