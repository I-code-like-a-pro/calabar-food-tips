# Team brief: weekly food price tips for Calabar families

Hackathon project. Written 12 December 2026. **Starting city: Calabar** (changed from Lagos, because the hackathon is there).

## What we are building

A free WhatsApp message, once a week, that tells a Calabar family **what to buy, what to delay and what to swap**, based on this week's market prices, so the family can still afford enough to eat.

We are not building a price list or an app to download.

**Read this first:** we planned to lead with price *prediction*. We tested it on past prices for the South South region, which includes Calabar, and it did not work well enough (see "What the data showed"). So **we predict only when we can trust the prediction, and give a swap when we can't**, instead of a confident wrong answer. The project lead clarified this on 14 December 2026. **Update, 15 December 2026:** predictions now come from a small neural network, pre-trained on 74 Nigerian markets and fine-tuned on recent prices. The bar is 80%, and we start with the one food the model predicts best. Garri clears it: when the model was sure, garri cost more 3 months later 91% of the time (68 of 74). Rice, beans and other foods get a swap or another tip. **Update, 16 December 2026:** rice's version of the model also sees the naira-to-dollar exchange rate, and rice now clears the bar too: right 72 of 87 times (83%). It predicts rice only when it has the current month's rate, which the backend fetches from the Central Bank of Nigeria every 6 hours. The bot only sends and receives WhatsApp messages. **Update, later on 16 December 2026:** the model now learns from rice and garri only, averages nine networks, and each food has its own bar: **garri 90%** (right 28 of 31 times when at least 90% sure), **rice 80%** (49 of 57, 86%). Rice did not reach 90% in any fair test, and its record leans on the 2023 devaluation year.

## The problem

- **The main aim (project lead, 16 December 2026):** food prices keep rising while salaries stay the same, so the same pay buys less food. Many average families cannot afford enough to eat: they eat smaller portions, skip meals or go hungry. Cort is built to help them still afford to eat, and eat enough. Saving money is only a side effect, for families whose situation is less tight. Pitch it this way, not as a savings tool.
- Food prices in Cross River State were reported up 16.3% in a year in October 2026, against about 19% nationally ([Nairametrics, citing NBS](https://nairametrics.com/2026/11/17/top-10-most-affordable-states-to-live-in-nigeria-in-october-2026/)). Don't use the 31% figure from earlier drafts: that was Lagos.
- Prices also fall. Nationally, garri fell about 40% and beans about 45% in the year to April 2026 ([Nairametrics, citing NBS](https://nairametrics.com/2026/06/02/nbs-garri-prices-tumble-39-8-beans-fall-44-8-in-april-2026/)). Telling a family to stock up at the wrong time costs them money.

## What was agreed

| Topic | Decision |
|---|---|
| User | Average Calabar families whose pay no longer buys enough food, with a little room to change what they buy |
| Price | Free for families. No paid partners |
| Promise | Advice on what to do this week. A prediction from our price model only for garri (90% bar) and rice (80% bar). Otherwise a swap |
| Channel | One short WhatsApp message a week |
| Foods | Beans, garri, rice, yam, onions |
| Fresh prices | Collected in Calabar. **Our contact is in Lagos, so we need a collector here** |
| Test | Run by hand with a phone, with 5 to 10 families who agree to take part |
| Safety | Never say "stock up". Stay silent when unsure. Publish how often we were right |
| Success | At least half the families say a tip changed something they bought |

## What the data showed

Source: [World Bank Real-Time Food Prices](https://microdata.worldbank.org/index.php/catalog/4503), Nigeria, file dated 17 November 2026. We used surveyed prices only and ignored modelled ones.

**1. Seasonal prediction is too weak.** We replayed the past, month by month, using only earlier years. The rule, fixed before looking at results: give a tip only if there were at least 5 earlier years and 70% of them moved the same way. A move under 1% counted as a miss.

| Area | Food-months tested | Tips given | Tips that were right |
|---|---|---|---|
| South South average | 156 | 30 | 16 (53%) |
| Lagos | 351 | 10 | 5 (50%) |

**2. Swaps need no prediction, and their value changes.** Across the South South, rice has cost between 1.4 and 3.1 times as much per kg as garri since 2017. In May 2026, the latest surveyed month, rice was about ₦2,264 per kg and garri ₦944. That is 2.4 times, against a usual 2.2, a gap of about ₦1,320 per kg.

**That is only 10% above usual, so our 15% swap rule would have stayed silent.** Don't lower the threshold just to get a tip for the demo. Use fresh prices, or label the example as made up.

**3. There is no surveyed price history for Calabar itself.**

| Food | What we have |
|---|---|
| Garri, rice, maize | South South average, January 2017 to May 2026. Not Calabar prices |
| Beans, yam, onions | **No surveyed prices** for Calabar or the South South |

Rice and garri barely change from February to May 2026 in this data, so some recent values may be carried forward. Treat the history as a rough guide to "usual", use our own prices for "today", and never present a modelled price as a real one.

## How it works

1. **Collect:** someone visits two markets, such as Watt Market and Marian Market, on the same day and records each price with the size of the measure.
2. **Convert:** turn every price into naira per kg. Weigh or agree the kg in a paint bucket once for each food.
3. **Decide:** run the tip rules below.
4. **Review:** a person reads every tip before it goes out.
5. **Send:** one team member sends it to the families.
6. **Ask:** a few days later, record what each family did.

### Tip rules

The percentages are starting points, not tested values. Keep them in one settings file.

| Rule | Send when | Message |
|---|---|---|
| **Swap** (main) | The price ratio of two staples is at least 15% above its usual level | "Rice is unusually expensive next to garri this week. Swapping 1 kg saves about ₦X." |
| **Cheaper market** (strongest at the start) | The same food is at least 10% cheaper at the other market | "Garri is ₦X less per kg at market B." Mention transport cost |
| **Sharp rise** | A food rose at least 10% since last week | "Onions jumped this week. Buy only what you need." Don't claim the price will fall |
| **Prediction** (checked first) | The price model is at least as sure as the food's bar (garri 90%, rice 80%), and it was right at least that often over 10 or more past tries for that food. Today garri and rice pass, 3 months ahead (rice only with this month's exchange rate). If not, use the swap rule | "Garri will likely cost more in 3 months. If you need it, buy it now. This is a prediction from our price model. It was right 9 times in 10 before, so it can be wrong." |
| **Silence** | Nothing above applies | "No big changes this week. Buy as normal." |

- Send one main tip per message.
- Cheaper market needs no price history, so it works for all the foods from day one. Swap relies on the regional average until we have our own records.
- Swap works for rice, garri and maize, where we have a usual level. For beans, onions and yam, compare this week's prices only.
- A swap is about cost, not nutrition. Garri has much less protein than beans, so never suggest replacing beans with garri.

### Example message

> **Food tip, week of 14 December (example prices)**
> Rice is unusually expensive next to garri this week.
> Swap 1 kg of rice for garri and save about ₦1,500.
> Beans and yam: no tip this week, buy as normal.
> Did this help? Reply YES or NO.

## What to build

**Must have**
- A form or sheet to enter prices: date, market, food, price, measure, kg per measure, who reported it
- The tip rules, as one function that takes prices and returns a tip or silence
- A page that shows the message as a WhatsApp-style chat, for one example family with a weekly budget
- A log of tips sent and replies

**Nice to have**
- A slide or chart with the replay results above
- The message in Pidgin or Efik, checked by a fluent speaker

**Changed on 14 December 2026:** we are building a WhatsApp bot (see `README.md`). A person still checks every tip before it goes out.

**Not now:** a downloadable app, tomatoes (not in our price history), payments, other cities.

**Suggested approach:** a shared spreadsheet for data, a small Python or JavaScript script for the rules, and one web page for the demo. Use whatever the team knows best.

### Getting the price history

No login is needed. This returns the South South average, as CSV:

```
https://microdata.worldbank.org/api/tables/data/fcv/wld_2021_rtfp_v02_m?ISO3=NGA&mkt_name=South%20South&fields=mkt_name,price_date,gari_fao,rice_fao,maize_fao&limit=1000&format=csv
```

- Columns without a prefix are surveyed prices. Columns starting `c_` include modelled values.
- `gari_fao`, `rice_fao` and `maize_fao` are per kg.

## Done means

- [ ] Entering one week of real prices produces a tip or a clear "no tip"
- [ ] Every number in a message can be traced to a price and a date
- [ ] Example or modelled prices are labelled as such on screen
- [ ] At least one real tip has reached the test families, and their replies are logged

## Protecting the families

- Ask permission before adding anyone, and let them stop at any time.
- One team member keeps the phone numbers. The team works with "Family 1", "Family 2" and so on.

## What to tell the judges

- **"Doesn't this exist?"** [Pricesense](https://nairametrics.com/2024/10/03/bank-of-industry-launches-mobile-app-to-check-food-prices-in-different-states) shows prices and [Coldtivate](https://engrxiv.org/preprint/view/3341) forecasts for farmers. We tell a family what to do this week. (We haven't done a full search for rivals.)
- **"Does the prediction work?"** For garri, yes: tested year by year on data it had never seen, the model was right 90% of the time when at least 90% sure (28 of 31). Rice was right 86% of the time (49 of 57) with an 80% bar, once the model also saw the naira-to-dollar rate. We say plainly that rice's record leans on the 2023 devaluation year. Other foods get a swap instead of a confident wrong answer. See `model/train.py`.
- **"Do families save money?"** The test is too small to prove that. It shows whether they understand and act on the tips.
- **"How does it keep running?"** Free for families, cheap to run, and could be funded by an NGO or government food programme.

## Still open

**Most urgent: who collects prices in Calabar, and which 5 to 10 local families will take part?**

1. Should we add maize? It wasn't in the agreed foods, but it has good price history.
2. When is the submission due, and what are the judging criteria?
3. Who does what on the team?
4. Which two markets can we reach every week?
