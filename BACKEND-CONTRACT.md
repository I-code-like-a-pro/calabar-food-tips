# Backend contract

The project has three parts:

| Part | Folder | Who builds it |
|---|---|---|
| WhatsApp bot | `bot/` | Bot team |
| Prediction model | `model/` | Bot team |
| Backend: families, prices, tips, team page | yours | Backend developer |
| Temporary stand-in backend | `stand-in-backend/` | Used until the real backend is ready, then deleted |

The bot stores nothing about families. It asks the backend, through the six calls below. The backend sends tips through the bot, with one call.

```
Family's WhatsApp ──► Bot ──(6 calls: /bot/...)──► Backend ◄── Team page
                      ▲                               │
                      └────────(POST /send)───────────┘
```

`stand-in-backend/` is a working example of everything here. The test "the contract over HTTP" in `stand-in-backend/test/stand-in.test.ts` shows, step by step, the answers your backend must give.

## 1. Calls the backend must answer

- `POST <BACKEND_URL>/bot/<name>`, with a JSON body, answered with JSON and status 200.
- Each call carries `Authorization: Bearer <BACKEND_KEY>`. Refuse any other key with status 401.
- Answer within 10 seconds. If the backend fails, the family gets "Sorry, something went wrong on our side".
- `address` is the family's WhatsApp address, as text of up to 200 characters. It is a phone number such as `2348012345678`, or a WhatsApp ID such as `2348012345678@s.whatsapp.net` or `123456789@lid`. Store it exactly as given. It is personal data: never show it on the team page or in logs.

| Call | Body | Answer | What the backend does |
|---|---|---|---|
| `seen` | `{"address"}` | `{"joined": true}` or `{"joined": false}` | Called for **every** message. If the family has joined, note the time: Meta needs it to choose text or template. If not, **save nothing**. |
| `join` | `{"address"}` | `{"result": "joined"}` or `"already"` | Add the family. |
| `stop` | `{"address"}` | `{"result": "stopped"}` or `"not-joined"` | **Delete the address**, and any WhatsApp message IDs sent to it, since they can contain the number. Counts without the number may stay. |
| `latest-tip` | `{"address"}` | `{"message": "..."}` or `{"message": null}` | The newest tip that has gone out in the last 8 days, or null. Note that this family has now seen it, so they can answer YES or NO. Real tips win over example tips. |
| `answer` | `{"address", "answer"}` | `{"result": "saved"}`, `"nothing-to-answer"` or `"yes-first"` | `answer` is one of the four below. Applies to the newest tip this family received. |
| `failed` | `{"messageId", "error"}` | `{"ok": true}` | WhatsApp could not deliver a message (Meta only). Mark that delivery as failed. |

The four answers:

| `answer` | Family sent | Save | If they have no tip to answer |
|---|---|---|---|
| `yes` | YES | helped = yes | `nothing-to-answer` |
| `no` | NO | helped = no, and clear "changed" | `nothing-to-answer` |
| `changed` | 1 | bought something different = yes | `yes-first` if they have not said YES |
| `not-changed` | 2 | bought something different = no | `yes-first` if they have not said YES |

A family may change their answer. Count each family once per tip.

## 2. The call the bot answers

To send a tip, call the bot once per family:

```
POST <bot address>/send
Authorization: Bearer <BOT_KEY>
Content-Type: application/json

{"to": "<address>", "text": "<the whole tip>", "lastWroteAt": "2026-12-16T10:00:00Z"}
```

| Answer | Meaning |
|---|---|
| `200 {"id": "..."}` | Sent. Keep the `id`: a later `failed` call names it. It may be `null` |
| `502 {"error": "..."}` | WhatsApp did not take it, for example "WhatsApp is not linked yet". Mark it failed and retry later |
| `400` | Missing or bad `to` or `text` |
| `401` | Wrong key |

- `lastWroteAt` is the last time `seen` was called for this family. With Meta, a family quiet for 24 hours gets the approved template instead of free text. Send it if you have it.
- With Baileys, the bot waits 3 seconds between messages, so WhatsApp does not take them for spam. Send one family at a time, and wait for each answer.
- `GET /status` with the same key gives `{"provider", "state", "number"}`. `state` is `connected` or `ready` when the bot can send.

## 3. Using the prediction model

The prediction model is a small **neural network**, trained by `model/train.py` and saved in `model/model.json`. `model/predict.ts` runs it in TypeScript, so the backend needs no Python. `model/rules.ts` puts it together with the other tips (swap, cheaper market, sharp rise) and returns one tip, with its types. Node.js 22.18 or later runs the `.ts` files directly.

```js
import { decideTip, fullMessage } from './model/rules.ts';

const tip = decideTip([
  // per food: prices at the two markets, the average naira per kg last week and 4 weeks ago,
  // and the price per kg for each month, oldest first, this month last. The model needs at least this month and last.
  { name: 'Rice',  a: { price: 9800, kg: 4 }, b: { price: 10000, kg: 4 }, last: 2400, month: 2250,
    history: [{ month: '2026-11', perKg: 2250 }, { month: '2026-12', perKg: 2440 }] },
  { name: 'Garri', a: { price: 3800, kg: 4 }, b: { price: 3880, kg: 4 }, last: 940,  month: 930,
    history: [{ month: '2025-12', perKg: 620 }, /* ...every month... */ { month: '2026-11', perKg: 930 }, { month: '2026-12', perKg: 950 }] }
], ['Watt Market', 'Marian Market']);

tip.kind;     // predict, swap, market, rise, none or empty
tip.message;  // the tip itself
tip.why;      // one line for the team, never sent
tip.checks;   // what each check found, to show the team

fullMessage(tip, '16 December 2026', false); // the whole WhatsApp message. true = label it as example prices
```

- Foods: Rice, Garri, Beans, Yam, Onions.
- **Keep every month's prices.** The model reads up to 13 months of history per food. Average all of a month's prices per kg for that food.
- The model learns and predicts rice and garri only. It predicts only for foods it is trusted for (`model.json` → `trusted`), and only when it is as sure as that food's bar (`model.json` → `bars`: garri 90%, rice 80%). `rules.ts` handles this for you.
- **Rice also needs the naira-to-dollar rate.** Rice is mostly imported, so its version of the model also sees how the naira moved against the US dollar. `model.json` holds the monthly rates it was trained with, which run a few months behind. `model/rates.ts` fetches the newer ones for you from the Central Bank of Nigeria, keeps every day in a file, and gives each month's average:
  ```js
  import { SETTINGS } from './model/rules.ts';
  import { RateBook } from './model/rates.ts';
  const rates = new RateBook('data/ngn-usd-daily.json');
  rates.start(); // checks now, then every 6 hours; a failed check keeps the rates it has
  decideTip(foods, markets, { ...SETTINGS, rates: rates.months() });
  ```
  `rates.status()` gives the newest month, its rate, the newest day, and any problem, for the team page. The stand-in does exactly this.
  Without this month's rate, rice gets no prediction (the check says so) and the other tips carry on as normal. The other foods don't use the rate.
- Once Calabar has 24 months of its own prices, export them as `month,food,price_per_kg` and run `python model/train.py --calabar that-file.csv` to fine-tune the model on them. The bot team can do this.
- **A person must read and approve every tip before it goes out.** Send exactly the text they approved.
- Never mix example prices with real ones.
- If the backend is not written in TypeScript or JavaScript, tell the bot team: we can put the model behind a web address.

`stand-in-backend/src/tips.ts` shows all of this working: saving prices, filling in last week and 4 weeks ago, building each food's monthly history, checking for typing mistakes, the approval, and sending with retries.

## 4. Switching from the stand-in to the real backend

In the bot's `.env`:

```
BACKEND_URL=https://your-backend.example
BACKEND_KEY=<the key the backend accepts, at least 20 characters>
BOT_KEY=<the key the bot accepts, at least 20 characters>
```

Then delete `stand-in-backend/` and the few lines marked "stand-in" in `bot/src/main.ts`. Share the two keys privately, never in a group chat or on GitHub.

To try your backend against the stand-in's answers, run the bot with `BACKEND_KEY` set and `BACKEND_URL` empty. The stand-in then answers the same six calls at `http://localhost:3000/bot/...`.
