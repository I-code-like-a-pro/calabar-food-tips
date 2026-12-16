
# Cort

One free WhatsApp message a week that helps struggling Calabar families afford the food they need.

Built for the TCC Hackathon 2026, "Solve Local Problems with Global Solutions".

**Team:** Rhema Amasi, Emaediong Chrysanthus, Augustine David

## Contents

- [The problem](#the-problem)
- [The solution](#the-solution)
- [Quick start](#quick-start)
- [System requirements](#system-requirements)
- [Configuration](#configuration)
- [System design](#system-design)
- [The prediction model](#the-prediction-model)
- [API reference](#api-reference)
- [Project structure](#project-structure)
- [Security and privacy](#security-and-privacy)
- [Testing](#testing)
- [What was built during the sprint](#what-was-built-during-the-sprint)
- [AI tools we used](#ai-tools-we-used)
- [Honest limits](#honest-limits)
- [Next steps](#next-steps)

## The problem

Food prices in Cross River State rose about 16% in the year to October 2026 ([Nairametrics, citing NBS](https://nairametrics.com/2026/11/17/top-10-most-affordable-states-to-live-in-nigeria-in-october-2026/)). For many families, salaries stayed the same. The same pay buys less food, so the food money runs out before the family has eaten enough: some eat smaller portions, skip meals or go hungry.

**Our main aim** is to help these families still afford to eat, and eat enough. Saving money is a side effect, for families whose situation is less tight.

## The solution

A price list tells a family what food costs. Cort tells them **what to do about it**.

1. The team enters this week's prices from two Calabar markets (Watt and Marian).
2. Cort turns every price into naira per kg and looks for one useful tip.
3. A person reads the tip, then presses Send.
4. Families get it on WhatsApp and reply YES or NO.
5. The team page counts who it helped, and who bought something different because of it.

Our WhatsApp number is already live and linked. Families can join straight away and will receive their weekly tip on the day of the week they choose.

| Tip type | When it is sent |
|---|---|
| **Prediction** | The model is sure garri or rice will cost more in 3 months |
| **Swap** | Rice is at least 15% more expensive than usual next to garri |
| **Cheaper market** | The same food is at least 10% cheaper at one market |
| **Sharp rise** | A food rose at least 10% since last week |
| **Buy as normal** | None of the above applies |

The rules are checked in this order, and each family gets one tip.

**Families can send:** `JOIN`, `TIP`, `YES`, `NO`, `1`, `2`, `HELP`, `STOP`. After YES, `1` means "I bought something different" and `2` means "I did not".

**It can work anywhere.** Another city needs its own market names, weekly prices and usual rice-to-garri price. The prediction model learned from Nigerian prices, so another country would need its own training data.

## Quick start

You need [Node.js](https://nodejs.org) 22.18 or newer.

```bash
npm install
npm start
```

The app starts in **test mode**, which sends no real messages.

| Page | Address |
|---|---|
| Team page | http://localhost:3000 |
| Pretend family phone | http://localhost:3000/phone |
| WhatsApp link page | http://localhost:3000/link |
| Public website | http://localhost:3000/website/ |

**Try the full loop:**

1. Open the pretend phone, press "Hi", then "JOIN".
2. Open the team page and load the example prices, or enter your own.
3. Read the tip and send it.
4. Go back to the phone and reply `YES`, then `1`.
5. Check the counts on the team page.

To connect real WhatsApp, follow [WIRING.md](WIRING.md).

## System requirements

### Software

| Requirement | Version | Needed for |
|---|---|---|
| Node.js | 22.18 or newer | Everything. It runs the TypeScript files directly |
| npm | Comes with Node.js | Installing packages |
| A modern web browser | Any current one | Team page, test phone, website |
| Python 3, NumPy, scikit-learn | Current versions | Only to retrain the model |

### Hardware and network

| Item | Requirement |
|---|---|
| Computer | Any laptop or small server that can run Node.js |
| Storage | A disk that is **not wiped** on restart (for live use) |
| Internet | Needed for WhatsApp, the exchange rate and the optional AI writer |
| Bot phone number | A spare WhatsApp number (live mode with Baileys) |
| Families | A phone with WhatsApp. Nothing to install |

### Functional requirements

| ID | The system must |
|---|---|
| FR1 | Let a family join with `JOIN` (or by booking on the website) and leave with `STOP` |
| FR2 | Let the team enter prices and sizes for five foods at two markets |
| FR3 | Warn about prices that look like typing mistakes |
| FR4 | Produce one tip from the week's prices |
| FR5 | Require a person to check the tip before it is sent |
| FR6 | Send the tip to every joined family, and retry only failed ones |
| FR7 | Record YES/NO answers and whether the family bought differently |
| FR8 | Take demo bookings from the website |

### Non-functional requirements

| Area | How it is met |
|---|---|
| Privacy | The team page shows "Family 1", never a family's phone number |
| Reliability | If the AI writer or exchange rate fails, tips still work |
| Honesty | Every prediction says it can be wrong. Example prices are labelled |
| Simplicity | Families use plain WhatsApp replies |
| Portability | No build step for the bot, backend or model |

## Configuration

Copy `.env.example` to `.env`. Test mode works without it.

| Setting | Default | Purpose |
|---|---|---|
| `MODE` | `test` | `test` (pretend WhatsApp) or `live` |
| `ADMIN_PASSWORD` | empty | Team page password, at least 10 characters. Required when live |
| `PORT` | `3000` | Web server port |
| `DATA_DIR` | `data` | Database, WhatsApp login and saved rates |
| `WHATSAPP_PROVIDER` | `baileys` | `baileys` (QR code) or `meta` (Cloud API) |
| `BACKEND_URL` | empty | Empty uses the stand-in backend |
| `BACKEND_KEY`, `BOT_KEY` | empty | Shared keys, at least 20 characters |
| `GROQ_API_KEY` | empty | Turns on the optional AI tip writer |
| `GROQ_MODEL` | `openai/gpt-oss-120b` | The Groq model that words the tips |
| `DEMO_PHONES` | empty | The team's own numbers, with commas between them. Each booking from one gets the welcome and a tip, every time |
| `WEBSITE_ORIGIN` | empty | Address of a separately hosted website |
| `TRUST_PROXY` | `no` | `yes` only behind a proxy |
| `SEND_EXAMPLES_LIVE` | `no` | Keep `no` when real families have joined |

[.env.example](.env.example) lists the Meta keys too.

## System design

### Use case diagram

```mermaid
flowchart LR
    family["Family"]
    team["Team member"]
    visitor["Website visitor"]
    cbn["Central Bank of Nigeria"]

    subgraph cort["Cort"]
        join["Join or leave"]
        tip["Get the latest tip"]
        answer["Answer YES or NO"]
        prices["Enter market prices"]
        send["Check and send tip"]
        results["View results"]
        link["Link WhatsApp number"]
        book["Book a demo"]
        invite["Invite a booking"]
        rate["Provide exchange rate"]
    end

    family --- join
    family --- tip
    family --- answer
    team --- prices
    team --- send
    team --- results
    team --- link
    team --- invite
    visitor --- book
    cbn --- rate
```

### Architecture

```mermaid
flowchart TB
    family["Family"] <--> wa["WhatsApp API"]
    wa <--> bot["Bot"]
    bot --> backend["Backend"]
    backend --> bot
    team["Team page"] <--> backend
    site["Website"] --> backend
    backend --> db["SQLite"]
    backend --> rules["Rules and model"]
    cbn["CBN exchange rate"] --> backend
    backend -. "optional" .-> groq["Groq AI"]
```

The bot stores nothing about families, so the backend can be replaced without changing it. See [BACKEND-CONTRACT.md](BACKEND-CONTRACT.md). In the default setup, the bot and stand-in backend run in one process and call each other directly.

### Sequence diagram: a week with Cort

```mermaid
sequenceDiagram
    participant F as Family
    participant B as Bot
    participant S as Backend
    participant T as Team

    F->>B: JOIN
    B->>S: join
    S-->>B: joined
    B-->>F: You have joined

    T->>S: Save prices
    S-->>T: Tip
    T->>S: Send checked tip
    S->>B: Send tip
    B->>F: Weekly food tip

    F->>B: YES
    B->>S: answer yes
    B-->>F: Bought differently?
    F->>B: 1
    B->>S: answer changed
    B-->>F: Thank you
```

### Database diagram

The stand-in backend uses SQLite. Test and live data are kept in separate files.

```mermaid
erDiagram
    FAMILIES ||--o{ DELIVERIES : receives
    TIPS ||--o{ DELIVERIES : has
    FAMILIES {
        int id PK
        text phone
        text joined_at
        text stopped_at
    }
    TIPS {
        int id PK
        text week
        text kind
        text message
        text sent_at
    }
    DELIVERIES {
        int id PK
        int tip_id FK
        int family_id FK
        text status
        int helped
        int changed
    }
    PRICES {
        text week PK
        text food PK
        text market
        real price
        real kg
    }
    BOOKINGS {
        int id PK
        text name
        text phone
        text booked_at
        text invited_at
    }
```

## The prediction model

A small neural network predicts whether **garri** or **rice** will cost more **3 months** from now.

- It is pre-trained on 6,240 months of surveyed rice and garri prices from 71 Nigerian markets (World Bank).
- It is fine-tuned on Calabar's own prices once we have 24 months of them.
- Nine networks (hidden layers of 16 and 8) are averaged, so one unlucky start does not decide.
- Training is in Python. Predictions run in TypeScript from `model/model.json`.

**Sure, or swap.** A wrong prediction can make a struggling family spend money it did not need to spend. So each food has a bar: the model must be at least that sure now, and have been right at least that often before. We tested year by year on southern markets, using only data from before each year.

| Food | Bar | Right when the model was that sure |
|---|---|---|
| Garri | 90% | 28 of 31 (90%) |
| Rice | 80% | 49 of 57 (86%) |

We tried five approaches to get both foods to 90%. Garri got there and rice did not. Rice's record also leans on 2023, the year the naira was devalued: rice rose in 56 of 60 test cases that year. Without 2023, rice is closer to 75%.

**Exchange rate.** Rice is mostly imported, so its version of the model also sees the naira-to-dollar rate. The backend fetches it from the Central Bank of Nigeria every 6 hours and keeps every day. Our check found CBN monthly averages within 0.25% of the World Bank figures used in training (December 2024 to August 2026). If the CBN is down, saved rates are kept. Without this month's rate, rice gets no prediction. Fetch by hand with `npm run rates`.

**Retrain** (takes about 15 minutes, and needs `model/data/nigeria-prices.csv`):

```bash
pip install scikit-learn numpy
python model/train.py
python model/train.py --calabar your-prices.csv   # columns: month,food,price_per_kg
```

### Optional AI tip writer

With a `GROQ_API_KEY`, a model on Groq (`openai/gpt-oss-120b` by default) rewords the tip. It does not choose the tip. Its wording is rejected if it changes a price or percentage, adds a link, promises too much, or is too long. A person still approves it. See [the tip writer guide](stand-in-backend/tip-writer/README.md).

## API reference

| Endpoint | Caller | Access | Purpose |
|---|---|---|---|
| `POST /bot/seen`, `join`, `stop`, `latest-tip`, `answer`, `failed` | Bot | `BACKEND_KEY` | The six backend calls |
| `POST /send` | Backend | `BOT_KEY` | Send one message |
| `GET /status` | Backend | `BOT_KEY` | WhatsApp connection state |
| `GET`, `POST /webhook` | Meta | Verify token / signature | Incoming messages |
| `POST /api/login` | Team | Password | Sign in |
| `/api/state`, `/api/prices`, `/api/send`, `/api/example` | Team page | Signed in | Prices and tips |
| `/api/bookings`, `/api/invite` | Team page | Signed in | Demo bookings |
| `/api/whatsapp`, `/api/chat` | Team | Signed in | Link status and test phone |
| `POST /api/book-demo` | Website | Public, 10 per hour | Book a demo |
| `GET /health` | Host | Public | Health check |

Without `ADMIN_PASSWORD`, the pages are open only on the computer running the app.

## Project structure

```text
.
├── bot/                   WhatsApp bot and web server
│   ├── src/               conversation, WhatsApp providers, sign-in, config
│   ├── public/            sign-in, link and test phone pages
│   └── test/
├── model/                 price model and tip rules
│   ├── train.py           training and year-by-year testing
│   ├── predict.ts         runs the saved network
│   ├── rules.ts           chooses the tip (all thresholds live here)
│   ├── rates.ts           CBN exchange rate feed
│   ├── model.json         the trained network
│   └── data/              training data
├── stand-in-backend/      temporary backend and team page
│   ├── src/               contract calls, prices, tips, bookings, database
│   ├── tip-writer/        optional AI wording
│   └── test/
├── website/               built public website
├── website-demo/          source of the Book a demo page
└── tip-page/              the first one-page tip maker, from before the sprint
```

**Stack:** TypeScript on Node.js, SQLite (built into Node), [Baileys](https://github.com/WhiskeySockets/Baileys) and [qrcode](https://github.com/soldair/node-qrcode). The Book a demo page uses React, Vite, Tailwind CSS, shadcn/ui, react-hook-form and zod. Training uses Python, NumPy and scikit-learn.

To change the Book a demo page:

```bash
npm --prefix website-demo install
npm run build:website
```

More documents: [BACKEND-CONTRACT.md](BACKEND-CONTRACT.md), [WIRING.md](WIRING.md), [backend guide](stand-in-backend/README.md), [TEAM-BRIEF.md](TEAM-BRIEF.md).

## Security and privacy

- A family is added only after sending `JOIN`. `STOP` deletes its number.
- A website visitor gets no message until a team member presses "Send invitation". The team page shows only the last 3 digits of a booking's number.
- The bot and backend check each other with keys.
- With Meta, incoming messages must carry WhatsApp's signature.
- With Baileys, the bot ignores groups, status updates and its own messages, and waits 3 seconds between tips.
- Sign-in blocks further tries after 10 wrong passwords in 10 minutes.
- `.env` and `data/` are kept out of the repository.

## Testing

```bash
npm test
npm run typecheck
```

The tests cover the tip rules, the match between the Python and TypeScript model, the bot's conversations and the stand-in backend.

## What was built during the sprint

The sprint began on Monday 14 December 2026 at 4:00 PM.

Cort is a new project, made for this hackathon: it does not build on an existing one.

**Before the sprint** (the hackathon allowed teams to start early): the idea and research, the first prediction test, the first tip rules (JavaScript then), and a one-page tip maker (`tip-page/`) that only made text to copy.

**During the sprint:**

- The WhatsApp bot, with joining, leaving, tips and replies
- Two ways to reach WhatsApp: Baileys and Meta's Cloud API
- The bot-to-backend contract, with a client and a working stand-in
- The neural network price model, tested year by year
- The live naira-to-dollar feed from the Central Bank of Nigeria
- Saved weekly prices, so past weeks and months fill in by themselves
- Sending to all families, with retries for failures only
- Counts of who was helped and who changed what they bought
- The team page with sign-in, the test phone and automatic tests
- The public website, demo booking and invitations
- The optional AI tip writer
- The move to TypeScript

## AI tools we used

- **Claude Code** (Anthropic): wrote most of the code and tests, helped with research, and edited the demo video.
- **Claude** (Anthropic): helped write this README.
- **Inside the product:** the optional tip writer uses `gpt-oss-120b` on Groq. It words each week's tip warmly; it may not change any fact, and a person checks every tip before it is sent.
- **Higgsfield:** the people scenes at the start of the demo video (the mother at the market) are AI-generated. Everything else in the video is the real, working product.

## Honest limits

- No family has received a real tip yet.
- Baileys is not approved by WhatsApp, so the bot's number could be blocked. Meta's Cloud API is the safer choice for real use.
- "Usual" prices come from a World Bank South South average, not from Calabar itself.
- Beans, yam and onions have no Calabar price history yet. The model was tested on other Nigerian markets.
- The model is sure about garri mostly from November to March.
- Early in a month, rice uses that month's exchange rate so far, not the full average.

## Next steps

1. Test with 5 to 10 Calabar families. The goal is that at least half say a tip changed something they bought.
2. Collect weekly Calabar prices, then fine-tune the model at 24 months.
3. Build the production backend.
4. Add the option for families to choose which day of the week they want their tip.
