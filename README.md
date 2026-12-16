# Cort

One free WhatsApp message a week that helps struggling Calabar families afford the food they need.

Built for the TCC Hackathon 2026, "Solve Local Problems with Global Solutions".

**Team:** Rhema Amasi, Emaediong Chrysanthus, Augustine Ikechukwu

## The problem

Food prices in Cross River State rose about 16% in the year to October 2026 ([Nairametrics, citing NBS](https://nairametrics.com/2026/11/17/top-10-most-affordable-states-to-live-in-nigeria-in-october-2026/)). For many families, salaries stayed the same. The same pay buys less food, so the food money runs out before the family has eaten enough: some eat smaller portions, skip meals or go hungry.

**Our main aim** is to help these families still afford to eat, and eat enough. Saving money is a side effect, for families whose situation is less tight.

## What it does

1. The team enters this week's prices from two Calabar markets.
2. The tool turns every price into naira per kg and looks for one useful tip.
3. A person checks the tip and presses Send.
4. Families get it on WhatsApp, and reply YES or NO.
5. The team page counts who it helped, and who bought something different because of it.

**Sure, or swap.** Predictions come from a small neural network. It learns from rice and garri only: it is pre-trained on 6,240 months of surveyed rice and garri prices from 71 Nigerian markets (World Bank), and fine-tuned on Calabar's own prices once we have 24 months of them. It predicts whether a food will cost more 3 months from now. Each food has its own bar: **90% for garri, 80% for rice**. The model predicts a food only when it was right at least that often before and is at least that sure now. Nine networks are averaged, so one unlucky start does not decide. Tested year by year on southern markets, using only data from before each year, it was right **28 of 31 times (90%) for garri** when at least 90% sure. Rice is mostly imported, so its version of the model also sees how the naira moved against the US dollar: with it, rice was right **49 of 57 times (86%)** when at least 80% sure; without it, the model was almost never sure about rice. Rice needs the current month's exchange rate, so the backend fetches it from the Central Bank of Nigeria every 6 hours (see below). When there is nothing to predict, families get another tip: a swap, a cheaper market, a warning about a sharp rise, or "buy as normal".

**Why only garri and rice get predictions.** A wrong prediction can make a struggling family spend money they did not need to spend, so the model predicts a food only when it has proved itself on that food. It learns and predicts rice and garri only. We tried to get both to 90% (five separate approaches, all tested fairly): garri got there, rice did not, so rice keeps an 80% bar.

| Food | Bar | Right when the model was that sure | Predicted? |
|---|---|---|---|
| Garri | 90% | 28 of 31 (90%) | Yes |
| Rice | 80% | 49 of 57 (86%) | Yes. It uses the naira-to-dollar rate, which the backend fetches |

The other foods still get the simple tips each week (a cheaper market, or a warning that the price jumped), because those compare this week's prices and do not guess the future. Rice's record leans on 2023, the year the naira was devalued: rice rose in 56 of 60 test cases that year, so almost any "it will rise" was right. Without 2023, rice is closer to 75%. Its bar goes to 90% once it earns it.

**The exchange rate for rice.** Every 6 hours the backend asks the Central Bank of Nigeria for its official dollar rate (the NFEM market's weighted average for each working day) and keeps every day in `data/ngn-usd-daily.json`, so the history keeps growing. The model uses each month's average. We checked the CBN's averages against the World Bank figures the model was trained on: for every month from December 2024 to August 2026 they are within 0.25% of each other. The bot plays no part: its only job is sending and receiving WhatsApp messages. If the CBN cannot be reached, the backend keeps the rates it already has and the team page says so. The team page shows the latest rate under the tip. To fetch it by hand: `npm run rates`.

**What families can send:** `JOIN`, `TIP`, `YES`, `NO`, `HELP`, `STOP`.

## How it is split

| Part | Folder | Who |
|---|---|---|
| **WhatsApp bot**: talks to families on WhatsApp | `bot/` | Bot team |
| **Prediction model**: turns prices into one tip, and tests how often predictions come true | `model/` | Bot team |
| **Backend**: families, prices, tips and the team page | built separately | Backend developer |
| **Stand-in backend**: a temporary backend, so the bot works before the real one is ready | `stand-in-backend/` | Deleted once the real backend is ready |

The bot keeps nothing about families. It asks the backend through six calls, and the backend sends tips through the bot. [BACKEND-CONTRACT.md](BACKEND-CONTRACT.md) describes every call, and how the backend uses the model. **Building the backend?** Start with [stand-in-backend/README.md](stand-in-backend/README.md): what to build, which files matter, and how to run and test it.

## Run it

You need [Node.js](https://nodejs.org) 22.18 or newer. Node runs the TypeScript files directly, with no build step.

```
npm install
npm start
```

With no `BACKEND_URL` set, the bot uses the stand-in backend:

- Team page (stand-in): http://localhost:3000
- Pretend family phone: http://localhost:3000/phone
- WhatsApp link page: http://localhost:3000/link

It starts in **test mode**, which sends no real messages. Press "Hi" and "JOIN" on the test phone, then send a tip from the team page.

```
npm test
npm run typecheck
```

To connect real WhatsApp, follow [WIRING.md](WIRING.md). The simplest way is Baileys: scan a QR code on the link page with the bot's own WhatsApp number, with no keys needed.

## How it is built

| File | What it is |
|---|---|
| **Bot** | |
| `bot/src/conversation.ts` | What the bot replies to JOIN, TIP, YES, NO, 1, 2, HELP and STOP |
| `bot/src/backend.ts` | The backend contract, and the client that calls the real backend |
| `bot/src/whatsapp.ts` | The WhatsApp slot: Meta's Cloud API, the pretend phone, and the choice between them |
| `bot/src/baileys.ts` | WhatsApp through Baileys: link a number by QR code |
| `bot/src/server.ts` | The bot's web server: webhook, `/send` for the backend, link page, test phone |
| `bot/src/main.ts` | Starts the bot |
| **Model** | |
| `model/train.py` | Pre-trains and fine-tunes the neural network, tests it year by year, and saves it to `model/model.json` |
| `model/predict.ts` | Runs the saved network in TypeScript, so the bot and backend need no Python |
| `model/data/nigeria-prices.csv` | The training data: World Bank surveyed prices for 74 Nigerian markets (the model uses their rice and garri) |
| `model/rules.ts` | Turns this week's prices into one tip: the model's prediction when it is sure, otherwise a swap or another tip. Every threshold in one place. The tip page runs it in the browser too |
| `model/data/ngn-usd.csv` | Naira per US dollar by month (World Bank), which rice's version of the model was trained on |
| `model/rates.ts` | Fetches the naira-to-dollar rate from the Central Bank of Nigeria every 6 hours and keeps every day, for rice's predictions |
| `model/prediction-test/` | The earlier rule-based test, kept to compare against |
| **Stand-in backend** | |
| `stand-in-backend/src/standin.ts` | The six contract calls, kept in SQLite |
| `stand-in-backend/src/tips.ts` | Weekly prices, checks for typing mistakes, sending with retries |
| `stand-in-backend/tip-writer/` | Optional AI tip writer: a Hugging Face model rewords the tip; the key and model go in `.env` |
| `stand-in-backend/public/team.html` | The team page, with its script in `team.ts` |
| `tip-page/` | The one-page tip maker from before the sprint, at `/tip-page` on the stand-in backend |
| **Website** | |
| `website/` | Cort's public website, served at `/website/`: the home page (plain HTML) and the built Book a demo page |
| `website-demo/` | Source of the Book a demo page: React, Tailwind and a [shadcn/ui](https://ui.shadcn.com) form (react-hook-form and zod). `npm run build:website` builds it into `website/` |

**Stack:** TypeScript end to end, on Node.js 22, which runs it directly: the bot, the backend, the model's predictions and tips, the tests, and the pages' scripts. The server strips the types from page scripts as it sends them to the browser, so there is no build step. `npm run typecheck` checks the Node code and the browser code. Only training is Python. The web server, the SQLite database, the tests and the security checks use only what comes with Node.js. Outside packages: [Baileys](https://github.com/WhiskeySockets/Baileys) to connect to WhatsApp, and [qrcode](https://github.com/soldair/node-qrcode) to draw the QR code. The Book a demo page is TypeScript too, with React, Tailwind CSS and shadcn/ui; it is built ahead of time, so running the bot needs none of them. To change it: `npm --prefix website-demo install`, then `npm run build:website`. The price model is trained in Python with [scikit-learn](https://scikit-learn.org) and NumPy. Python is needed only to retrain it: `pip install scikit-learn numpy`, then `python model/train.py`.

**Safety**
- Nobody is added unless they send `JOIN`. `STOP` deletes their number.
- The team page shows "Family 1", "Family 2", never phone numbers.
- The bot and the backend check each other with keys. Keys stay in `.env`, and the WhatsApp login stays in `data/`. Neither is uploaded.
- With Meta, incoming messages must carry WhatsApp's signature, or they are refused.
- With Baileys, the bot ignores groups, status updates and its own messages, and waits 3 seconds between families when sending tips.
- Made-up prices are labelled, kept apart from real ones, and blocked from real families.

## What was built during the sprint

The sprint began on Monday 14 December 2026 at 4:00 PM.

**Before the sprint:** the idea and research, the prediction test, the tip rules (`model/rules.ts`, JavaScript then), and a one-page tip maker (`tip-page/index.html`) that only made text to copy.

**During the sprint:** everything in `bot/` and `stand-in-backend/`, and `BACKEND-CONTRACT.md`:
- the WhatsApp bot, with joining, leaving, tips and replies
- two ways to reach WhatsApp: Baileys (scan a QR code) and Meta's Cloud API
- the contract between the bot and the backend, with a client and a working stand-in
- the price model: a neural network, pre-trained on all Nigerian markets, fine-tuned on recent prices, tested year by year
- a live naira-to-dollar feed from the Central Bank of Nigeria, so rice can be predicted every month
- saved weekly prices, so last week, four weeks ago and each month's history fill in by themselves
- sending to all families, with retries only for the ones that failed
- counts of who was helped and who changed what they bought
- the team page with sign-in, the test phone, and the automatic tests
- everything written in TypeScript

## AI tools we used

- **Claude Code** (Anthropic): wrote most of the code, the tests and this README, and helped with research and the demo video.
- **Higgsfield**: made the people scenes and the voice in the demo video.

## Honest limits

- No family has received a real tip yet.
- The real backend is not built yet. The stand-in does its job until then.
- Baileys is not approved by WhatsApp, so WhatsApp could block the bot's number. Meta's Cloud API is the safe choice for real use.
- With Baileys, the bot reached WhatsApp and showed a real QR code, but no number has been linked yet. The Meta connection is tested only against a stand-in.
- "Usual" prices come from a World Bank average for the South South region, not from Calabar itself.
- Early in a month, rice's prediction uses that month's exchange rate so far (a few days), not the full month's average the model learned from. The CBN shows only about the last two years, so the backend's own saved file is the long history.
- Beans, yam and onions have no Calabar price history yet. The model's test is on other Nigerian markets, mostly the South South, South East and South West, not Calabar itself.
- The model is sure about garri mostly from November to March. With the 90% bar it predicts garri less often (31 times in the test, against 74 at 80%). In other weeks families get a swap or another tip instead.
- Rice's 86% leans on the 2023 devaluation year (see above).

## Next

Test with 5 to 10 Calabar families. The goal is that at least half say a tip changed something they bought. To add another city, the team needs its market prices and its usual rice-to-garri price.
