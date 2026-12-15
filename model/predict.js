// Runs Cort's trained price model (model.json, made by train.py) in JavaScript, so the bot and backend need no Python.
// features() must match train.py's features() exactly. model/test.js checks that both give the same chance.

const monthNumber = text => Number(text.slice(0, 4)) * 12 + Number(text.slice(5, 7)) - 1;

// history: this food's price per kg, one entry per month, e.g. [{ month: '2026-11', perKg: 950 }, ...].
// The last month in it is "now". Returns null when last month's price is missing too, as in training.
function features(history, food, foods) {
  const p = new Map();
  for (const h of history || []) if (h && h.perKg > 0 && /^\d{4}-\d{2}/.test(h.month)) p.set(monthNumber(h.month), h.perKg);
  if (!p.size) return null;
  const t = Math.max(...p.keys());
  if (!p.has(t - 1)) return null;
  const change = (a, b) => p.has(a) && p.has(b) ? Math.log(p.get(b) / p.get(a)) : null;
  const f = [];
  for (const k of [1, 2, 3, 6, 12]) {
    const x = change(t - k, t);
    f.push(x === null ? 0 : Math.max(-1, Math.min(1, x)), x === null ? 1 : 0);
  }
  const moves = [0, 1, 2, 3, 4, 5].map(i => change(t - i - 1, t - i)).filter(x => x !== null);
  if (moves.length >= 3) {
    const mean = moves.reduce((a, b) => a + b) / moves.length;
    f.push(Math.sqrt(moves.reduce((a, b) => a + (b - mean) ** 2, 0) / moves.length));
  } else f.push(0);
  const following = (t + 1) % 12;
  f.push(Math.sin(2 * Math.PI * following / 12), Math.cos(2 * Math.PI * following / 12));
  for (const x of foods) f.push(food.toLowerCase() === x ? 1 : 0);
  return f;
}

// The chance (0 to 1) that the price is at least 1% higher model.monthsAhead months later.
function chanceFromFeatures(f, model) {
  const x = f.map((v, i) => (v - model.scaler.mean[i]) / model.scaler.scale[i]);
  const each = model.networks.map(layers => {
    let a = x;
    layers.forEach((layer, n) => {
      const out = layer.bias.map((b, j) => a.reduce((sum, v, i) => sum + v * layer.weights[i][j], b));
      a = n < layers.length - 1 ? out.map(v => Math.max(0, v)) : out.map(v => 1 / (1 + Math.exp(-v)));
    });
    return a[0];
  });
  return each.reduce((a, b) => a + b) / each.length;
}

// Should we predict a rise for this food? Only if the model is sure enough now, and was right often enough before.
function predictRise(history, food, model) {
  const key = food.toLowerCase(), f = model && model.foods.includes(key) ? features(history, key, model.foods) : null;
  if (!f) return null;
  const chance = chanceFromFeatures(f, model), record = model.record[key] || { right: 0, tries: 0 };
  const rate = record.tries ? record.right / record.tries : 0;
  const trusted = record.tries >= model.minTries && rate >= model.trust;
  return { food, chance, months: model.monthsAhead, rate, record, trusted, sure: trusted && chance >= model.sure };
}

const api = { features, chanceFromFeatures, predictRise };
if (typeof module !== 'undefined') module.exports = api;
else if (typeof window !== 'undefined') window.CortPredict = api;
