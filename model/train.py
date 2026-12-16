"""Cort's price model: a small neural network that predicts whether a food will cost more 3 months from now.

Run:  python model/train.py
      python model/train.py --calabar model/data/calabar-prices.csv   (also fine-tune on Calabar's own prices)

1. Pre-train on every surveyed month of rice and garri from every Nigerian market in model/data/nigeria-prices.csv
   (World Bank Real-Time Food Prices). Only rice and garri: no other food is learned or predicted.
   Two versions are trained. The second also sees how the naira moved against the US dollar
   (model/data/ngn-usd.csv), and is used for the foods in RATE_FOODS: rice, which is mostly imported.
2. Fine-tune on recent prices: Calabar's own monthly prices once the team has collected at least 24 months.
3. Test it fairly: for each year from 2019, train only on what was known before that year, then predict that year.
   Each food has its own bar (BARS): garri 90%, rice 80%. A food is trusted only if, when the model was at least
   that sure, it was right at least that often over at least 10 predictions. Otherwise it gets a swap or another tip.
4. Save the trained network to model/model.json. model/predict.ts runs it in the bot and the backend, with no Python.
"""
import argparse, csv, json, math, os, sys, warnings
from datetime import date
import numpy as np
from sklearn.neural_network import MLPClassifier
from sklearn.preprocessing import StandardScaler

AHEAD = 3          # months ahead
SURE = 0.80        # the default bar: at least this sure now
TRUST = 0.80       # and right at least this often before
# Each food's own bar, used for both. Agreed on 16 December 2026: 90% for garri; rice stays at 80%,
# because it did not reach 90% in a fair test.
BARS = {'garri': 0.90, 'rice': 0.80}
MIN_TRIES = 10     # over at least this many predictions
RISE = 0.01        # a rise under 1% counts as no rise
SEEDS = 9          # nine networks, averaged, so one unlucky start does not decide (9 tested better than 3)
CALABAR_MONTHS = 24
# The model learns and predicts rice and garri only.
FOODS = ['rice', 'garri']
COLUMNS = {'gari_fao': 'garri', 'rice_fao': 'rice', 'rice': 'rice'}
# Markets closest to Calabar. Each food is tested here when they have it, otherwise everywhere.
SOUTH = {'South South', 'South East', 'South West', 'Aba', 'Lagos', 'Ibadan', 'Calabar'}
TESTED = FOODS
# Foods predicted by the version that also sees the naira-to-dollar rate. Agreed on 16 December 2026:
# the rate lets rice pass (it was never sure without it), but makes garri worse, so garri keeps the first version.
RATE_FOODS = ['rice']
HERE = os.path.dirname(os.path.abspath(__file__))


def month(text):  # '2026-11' or '2026-11-01' -> a month number
    return int(text[:4]) * 12 + int(text[5:7]) - 1


def load_nigeria(path):
    series = {}
    for r in csv.DictReader(open(path, encoding='utf-8-sig')):
        for col, food in COLUMNS.items():
            if r.get(col):
                series.setdefault((r['mkt_name'], col, food), {})[month(r['price_date'])] = float(r[col])
    return series


def load_calabar(path):
    """Calabar's own prices: one row per month and food, columns month,food,price_per_kg."""
    series = {}
    for r in csv.DictReader(open(path, encoding='utf-8-sig')):
        food = r['food'].strip().lower()
        if food in FOODS and r['price_per_kg']:
            series.setdefault(('Calabar', food, food), {})[month(r['month'])] = float(r['price_per_kg'])
    return series


def load_rates(path):
    """Naira per US dollar, one row per month: month,naira_per_dollar (official rate, monthly average)."""
    return {month(r['month']): float(r['naira_per_dollar']) for r in csv.DictReader(open(path, encoding='utf-8-sig'))}


def change(p, a, b):
    return math.log(p[b] / p[a]) if a in p and b in p and p[a] > 0 and p[b] > 0 else None


def features(p, t, food, rates=None):
    """What the network sees at the end of month t. model/predict.ts computes exactly the same.
    With rates, it also sees how the naira moved against the dollar over the last 1, 3, 6 and 12 months."""
    f = []
    for k in (1, 2, 3, 6, 12):  # how much the price moved over the last 1, 2, 3, 6 and 12 months
        x = change(p, t - k, t)
        f += [0.0 if x is None else max(-1.0, min(1.0, x)), 0.0 if x is not None else 1.0]
    moves = [change(p, t - i - 1, t - i) for i in range(6)]
    moves = [x for x in moves if x is not None]
    f.append(float(np.std(moves)) if len(moves) >= 3 else 0.0)  # how jumpy the price has been
    following = (t + 1) % 12  # the time of year
    f += [math.sin(2 * math.pi * following / 12), math.cos(2 * math.pi * following / 12)]
    f += [1.0 if food == x else 0.0 for x in FOODS]  # which food
    if rates is not None:
        for k in (1, 3, 6, 12):
            x = change(rates, t - k, t)
            f += [0.0 if x is None else max(-1.0, min(1.0, x)), 0.0 if x is not None else 1.0]
    return f


def samples(series, rates=None):
    X, y, info = [], [], []
    for (market, col, food), p in series.items():
        for t in sorted(p):
            if t + AHEAD in p and t - 1 in p:
                X.append(features(p, t, food, rates))
                y.append(1 if p[t + AHEAD] / p[t] - 1 >= RISE else 0)
                info.append((market, food, t))
    return np.array(X), np.array(y), info


def network(seed):
    return MLPClassifier(hidden_layer_sizes=(16, 8), alpha=1e-3, max_iter=200, random_state=seed)


def train(X, y, recent=None):
    """Pre-train on X, y. Then fine-tune gently on recent (X, y), if given."""
    scaler = StandardScaler().fit(X)
    nets = []
    for seed in range(SEEDS):
        net = network(seed).fit(scaler.transform(X), y)
        if recent is not None:
            net.learning_rate_init = 1e-4
            for _ in range(5):
                net.partial_fit(scaler.transform(recent[0]), recent[1])
        nets.append(net)
    return scaler, nets


def chance(scaler, nets, X):
    return np.mean([n.predict_proba(scaler.transform(X))[:, 1] for n in nets], axis=0)


def backtest(X, y, info):
    """Replay 2019 onwards. Each year the model knows only what was known before it."""
    t = np.array([i[2] for i in info])
    market = np.array([i[0] for i in info])
    food = np.array([i[1] for i in info])
    south_has = {f for f in TESTED if (np.isin(market, list(SOUTH)) & (food == f)).any()}
    where = np.array([f in TESTED and (m in SOUTH or f not in south_has) for m, f in zip(market, food)])
    record = {f: {'right': 0, 'tries': 0} for f in TESTED}
    for year in range(2019, max(t) // 12 + 1):
        known = t + AHEAD < year * 12
        test = where & (t // 12 == year)
        if not test.any():
            continue
        print(f'  testing {year}...', file=sys.stderr)
        p = chance(*train(X[known], y[known]), X[test])
        for c, f, ok in zip(p, food[test], y[test]):
            if c >= BARS.get(f, SURE):
                record[f]['tries'] += 1
                record[f]['right'] += int(ok)
    return record


def feature_checks(series, rates=None):
    """A few real price histories and their features, so model/test.ts can check predict.ts computes the same."""
    out = []
    for (market, col, food), p in sorted(series.items())[:40:8]:
        t = max(p)
        if rates is not None:  # end where the rates are known, so the rate inputs are tested too
            t = max((m for m in p if m in rates and m - 1 in p), default=t)
        if t - 1 in p:
            out.append({'food': food, 'features': features(p, t, food, rates),
                        'history': [{'month': label(m), 'perKg': p[m]} for m in sorted(p) if t - 14 < m <= t]})
    return out


def label(m):  # a month number -> '2026-11'
    return f'{m // 12}-{m % 12 + 1:02d}'


def export(scaler, nets, record, X, sources, series, rate):
    def layers(n):
        return [{'weights': w.tolist(), 'bias': b.tolist()} for w, b in zip(n.coefs_, n.intercepts_)]
    r_scaler, r_nets, Xr, rates = rate
    trusted = {f: r for f, r in record.items() if r['tries'] >= MIN_TRIES and r['right'] / r['tries'] >= BARS.get(f, TRUST)}
    model = {
        'about': 'Cort price model. Made by model/train.py. Hidden layers use ReLU, the output a logistic. Average the networks.',
        'trained': date.today().isoformat(), 'sources': sources,
        'monthsAhead': AHEAD, 'sure': SURE, 'trust': TRUST, 'bars': BARS, 'minTries': MIN_TRIES, 'foods': FOODS,
        'record': record, 'trusted': sorted(trusted),
        'scaler': {'mean': scaler.mean_.tolist(), 'scale': scaler.scale_.tolist()},
        'networks': [layers(n) for n in nets],
        # A few inputs and the chance the network gave them, so model/test.ts can check predict.ts gives the same.
        'checks': [{'features': x.tolist(), 'chance': float(c)} for x, c in zip(X[:5], chance(scaler, nets, X[:5]))],
        'featureChecks': feature_checks(series),
        # The second version, for RATE_FOODS. Same networks, plus 8 inputs from the naira-to-dollar rate.
        # It predicts only when the rate for the price's last month is known.
        'rate': {
            'foods': RATE_FOODS,
            'nairaPerDollar': {label(m): v for m, v in sorted(rates.items())},
            'scaler': {'mean': r_scaler.mean_.tolist(), 'scale': r_scaler.scale_.tolist()},
            'networks': [layers(n) for n in r_nets],
            'checks': [{'features': x.tolist(), 'chance': float(c)} for x, c in zip(Xr[:5], chance(r_scaler, r_nets, Xr[:5]))],
            'featureChecks': feature_checks(series, rates),
        },
    }
    out = os.path.join(HERE, 'model.json')
    json.dump(model, open(out, 'w', encoding='utf-8'))
    return out, trusted


def main():
    warnings.filterwarnings('ignore')
    ap = argparse.ArgumentParser()
    ap.add_argument('--calabar', help="Calabar's own monthly prices, to fine-tune on")
    args = ap.parse_args()
    series = load_nigeria(os.path.join(HERE, 'data', 'nigeria-prices.csv'))
    rates = load_rates(os.path.join(HERE, 'data', 'ngn-usd.csv'))
    sources = ['World Bank Real-Time Food Prices, Nigeria, surveyed prices only',
               f'World Bank Global Economic Monitor, naira per US dollar (official, monthly average), to {label(max(rates))}']
    recent = recent_r = None
    if args.calabar:
        calabar = load_calabar(args.calabar)
        months = len({m for p in calabar.values() for m in p})
        if months >= CALABAR_MONTHS:
            recent, recent_r = samples(calabar)[:2], samples(calabar, rates)[:2]
            series.update(calabar)
            sources.append(f"Calabar's own prices, {months} months, also used to fine-tune")
        else:
            print(f'Calabar has {months} months of prices. Fine-tuning waits for {CALABAR_MONTHS}.')
    X, y, info = samples(series)
    print(f'Pre-training on {len(y)} examples from {len(series)} price series.')
    print(f'Testing each year from 2019, using only earlier data, for both versions. This takes about 15 minutes.')
    record = backtest(X, y, info)
    Xr, yr, info_r = samples(series, rates)
    record_r = backtest(Xr, yr, info_r)
    print(f"\n{'food':8}{'without the rate':>18}{'with the rate':>16}")
    for f in TESTED:
        show = lambda r: f"{r['right']}/{r['tries']}" if r['tries'] else 'never sure'
        print(f"{f:8}{show(record[f]):>18}{show(record_r[f]):>16}")
    for f in RATE_FOODS:
        record[f] = record_r[f]  # each food is judged by the version it uses
    out, trusted = export(*train(X, y, recent), record, X, sources, series, (*train(Xr, yr, recent_r), Xr, rates))
    print(f"\n{'food':8}{'right when sure':>18}  trusted?  (rice uses the rate version)")
    for f, r in record.items():
        rate = f"{r['right']}/{r['tries']} {r['right'] / r['tries']:.0%}" if r['tries'] else 'never sure'
        print(f"{f:8}{rate:>18}  {'YES' if f in trusted else 'no'}")
    bars = ', '.join(f'{f} {b:.0%}' for f, b in BARS.items())
    print(f'\nSaved {os.path.relpath(out)}. Predicts {AHEAD} months ahead. Bars (sure now, and right before): {bars}.')


if __name__ == '__main__':
    main()
