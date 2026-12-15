"""Can we trust a price prediction? Replays the past month by month, using only what was known at the time.
Run: python test_predictions.py
The bar: send a prediction only if the same method, for the same food, was already right at least 80% of
the time over at least 10 earlier tries. A move under 1% counts as a miss.
Prices: World Bank surveyed prices for the South South region, which includes Calabar."""
import csv, os
GATE, TRIES, FLAT = .80, 10, .01
here = os.path.dirname(os.path.abspath(__file__))
rows = sorted(csv.DictReader(open(os.path.join(here, 'south-south-prices.csv'), encoding='utf-8-sig')), key=lambda r: r['price_date'])
def month(d): return int(d[:4]) * 12 + int(d[5:7]) - 1
def change(p, a, b): return p[b] / p[a] - 1 if a in p and b in p else None

# Each method looks only at prices up to last month (m - 1) and says 1 (will rise), -1 (will fall) or 0 (no prediction).
def seasonal(p, m):  # the same month in at least 5 earlier years went the same way 70% of the time
    v = [change(p, y - 1, y) for y in range(m - 12, min(p) - 1, -12)]; v = [x for x in v if x is not None]
    if len(v) < 5: return 0
    up, down = sum(x >= FLAT for x in v) / len(v), sum(x <= -FLAT for x in v) / len(v)
    return 1 if up >= .7 else -1 if down >= .7 else 0
def last_month(p, m):  # moved at least 3% last month, so expect the same way again
    x = change(p, m - 2, m - 1); return 0 if x is None or abs(x) < .03 else 1 if x > 0 else -1
def rose_last_month(p, m):  # rose at least 3% last month, so expect it to rise again. Rises only.
    x = change(p, m - 2, m - 1); return 1 if x is not None and x >= .03 else 0
def three_months(p, m):  # moved at least 5% over the last 3 months
    x = change(p, m - 4, m - 1); return 0 if x is None or abs(x) < .05 else 1 if x > 0 else -1
def up_on_year(p, m):  # up at least 20% on a year ago, and still rising last month. Rises only.
    y, x = change(p, m - 13, m - 1), change(p, m - 2, m - 1)
    return 1 if y is not None and y >= .2 and x is not None and x > 0 else 0
METHODS = (('same month in past years', seasonal), ('last month continues', last_month), ('rose 3% last month', rose_last_month),
           ('last 3 months continue', three_months), ('up 20% on the year', up_on_year))
FOODS = (('Garri', 'gari_fao'), ('Rice', 'rice_fao'), ('Maize', 'maize_fao'))

def replay(p, method, ahead):
    """Right or wrong for every prediction, and which ones the 80% bar would have let through."""
    hits, sent = [], []
    for m in sorted(p):
        x = change(p, m - 1, m - 1 + ahead)  # did it move the predicted way `ahead` months after the last known price?
        if x is None: continue
        g = method({k: v for k, v in p.items() if k < m}, m)
        if not g: continue
        ok = x * g >= FLAT
        if len(hits) >= TRIES and sum(hits) / len(hits) >= GATE: sent.append(ok)
        hits.append(ok)
    return hits, sent

def test():
    out = []
    for food, col in FOODS:
        p = {month(r['price_date']): float(r[col]) for r in rows if r[col]}
        for name, method in METHODS:
            for ahead in (1, 2, 3):
                hits, sent = replay(p, method, ahead)
                out.append((food, name, ahead, sum(hits), len(hits), sum(sent), len(sent), len(hits) >= TRIES and sum(hits) / len(hits) >= GATE))
    return out

if __name__ == '__main__':
    print(f"{'food':7}{'method':27}{'ahead':>6}{'right':>12}{'sent after bar':>17}  trusted now?")
    for f, n, ahead, a, b, c, d, now in test():
        print(f"{f:7}{n:27}{f'{ahead} mo':>6}{f'{a}/{b} {a/b:.0%}' if b else '-':>12}{f'{c}/{d}' + (f' {c/d:.0%}' if d else ''):>17}  {'YES' if now else 'no'}")
