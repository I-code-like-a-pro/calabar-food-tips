"""Can we trust a price prediction? Replays the past month by month, using only earlier months.
Run: python test_predictions.py
Rule fixed before looking at results: send a prediction only if the same method was already right
at least 70% of the time for that food, over at least 10 earlier tries. A move under 1% counts as a miss."""
import csv, os
GATE, TRIES, FLAT = .70, 10, .01
here = os.path.dirname(os.path.abspath(__file__))
rows = sorted(csv.DictReader(open(os.path.join(here, 'south-south-prices.csv'), encoding='utf-8-sig')), key=lambda r: r['price_date'])
def month(d): return int(d[:4]) * 12 + int(d[5:7]) - 1
def move(p, m): return p[m] / p[m - 1] - 1 if m in p and m - 1 in p else None
def seasonal(p, m):  # same month in earlier years, at least 5 years, 70% agreeing
    v = [move(p, y) for y in range(m - 12, min(p) - 1, -12)]; v = [x for x in v if x is not None]
    if len(v) < 5: return 0
    up, down = sum(x >= FLAT for x in v) / len(v), sum(x <= -FLAT for x in v) / len(v)
    return 1 if up >= .7 else -1 if down >= .7 else 0
def trend(p, m):  # last month moved at least 3%, so expect the same direction again
    x = move(p, m - 1); return 0 if x is None or abs(x) < .03 else 1 if x > 0 else -1
def long_trend(p, m):  # last three months moved at least 5% together
    if m - 1 not in p or m - 4 not in p: return 0
    x = p[m - 1] / p[m - 4] - 1; return 0 if abs(x) < .05 else 1 if x > 0 else -1
def test():
    out = []
    for food, col in (('Garri', 'gari_fao'), ('Rice', 'rice_fao'), ('Maize', 'maize_fao')):
        p = {month(r['price_date']): float(r[col]) for r in rows if r[col]}
        for name, f in (('same month in past years', seasonal), ('last month continues', trend), ('last 3 months continue', long_trend)):
            hits = []; sent = []
            for m in sorted(p):
                x = move(p, m); g = f({k: v for k, v in p.items() if k < m}, m) if x is not None else 0
                if not g: continue
                ok = x * g >= FLAT
                if len(hits) >= TRIES and sum(hits) / len(hits) >= GATE: sent.append(ok)
                hits.append(ok)
            out.append((food, name, sum(hits), len(hits), sum(sent), len(sent), len(hits) >= TRIES and sum(hits) / len(hits) >= GATE))
    return out
if __name__ == '__main__':
    print(f"{'food':7}{'method':28}{'right':>12}{'sent after gate':>18}  trusted now?")
    for f, n, a, b, c, d, now in test(): print(f"{f:7}{n:28}{f'{a}/{b} {a/b:.0%}' if b else '-':>12}{f'{c}/{d}' + (f' {c/d:.0%}' if d else ''):>18}  {'yes' if now else 'no'}")
