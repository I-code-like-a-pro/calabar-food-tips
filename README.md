# Calabar Food Tips

One free WhatsApp message a week that helps struggling Calabar families choose what to buy.

Built for the TCC Hackathon 2026, "Solve Local Problems with Global Solutions".

**Team:** _write every member's full name here. The rules require it._

## The problem

Food prices in Cross River State rose about 16% in the year to October 2026 ([Nairametrics, citing NBS](https://nairametrics.com/2026/11/17/top-10-most-affordable-states-to-live-in-nigeria-in-october-2026/)). Many families spend all their food money and have nothing left to save.

## What it does

1. The team enters this week's prices from two Calabar markets.
2. The tool turns every price into naira per kg and looks for one useful tip.
3. A person checks the tip and presses Send.
4. Families get it on WhatsApp, and reply YES or NO.
5. The team page counts who it helped, and who bought something different because of it.

**Sure, or swap.** It tries to predict first, but sends a prediction only if that method was right at least 70% of the time on past prices. Nothing has reached 70% yet (rice 68%, garri 58% with the method the tool uses), so families get another tip instead: a swap, a cheaper market, a warning about a sharp rise, or "buy as normal".

**What families can send:** `JOIN`, `TIP`, `YES`, `NO`, `HELP`, `STOP`.

## Run it

You need [Node.js](https://nodejs.org) 22.13 or newer. There is nothing else to install.

```
npm start
```

- Team page: http://localhost:3000
- Pretend family phone: http://localhost:3000/phone

It starts in **test mode**, which sends no real messages. Press "Hi" and "JOIN" on the test phone, then send a tip from the team page.

```
npm test
```

To connect real WhatsApp, follow [WIRING.md](WIRING.md).

## How it is built

| Part | What it is |
|---|---|
| `tip-page/rules.js` | The tip rules, with every threshold in one place |
| `bot/src/conversation.js` | What the bot replies |
| `bot/src/tips.js` | Weekly prices, checks for typing mistakes, sending |
| `bot/src/whatsapp.js` | The only file that talks to WhatsApp |
| `bot/src/server.js` | Web server, sign-in and webhook |
| `bot/src/db.js` | Storage, in one SQLite file |
| `bot/public/` | Team page, sign-in page and test phone |
| `prediction-test/` | Replays past World Bank prices to see how often predictions come true |

It uses Node.js with no outside packages.

**Safety**
- Nobody is added unless they send `JOIN`. `STOP` deletes their number.
- The team page shows "Family 1", "Family 2", never phone numbers.
- Keys stay in `.env`, and numbers stay in `data/`. Neither is uploaded.
- Incoming messages must carry WhatsApp's signature, or they are refused.
- Made-up prices are labelled, kept apart from real ones, and blocked from real families.

## What was built during the sprint

The sprint began on Monday 14 December 2026 at 4:00 PM.

**Before the sprint:** the idea and research, the prediction test, the tip rules (`tip-page/rules.js`), and a one-page tip maker (`tip-page/index.html`) that only made text to copy.

**During the sprint:** everything in `bot/`:
- the WhatsApp bot, with joining, leaving, tips and replies
- saved weekly prices, so last week and four weeks ago fill in by themselves
- sending to all families, with retries only for the ones that failed
- counts of who was helped and who changed what they bought
- the team page with sign-in, the test phone, and the automatic tests

## AI tools we used

- **Claude Code** (Anthropic): wrote most of the code, the tests and this README, and helped with research and the demo video.
- **Higgsfield**: made the people scenes and the voice in the demo video.

## Honest limits

- No family has received a real tip yet.
- The WhatsApp connection is tested against a stand-in, not yet against the real service.
- "Usual" prices come from a World Bank average for the South South region, not from Calabar itself.
- Beans, yam and onions have no price history yet.

## Next

Test with 5 to 10 Calabar families. The goal is that at least half say a tip changed something they bought. To add another city, the team needs its market prices and its usual rice-to-garri price.
