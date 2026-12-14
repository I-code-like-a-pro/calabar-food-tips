// Tip rules from TEAM-BRIEF.md. Change the numbers here, nowhere else.
const SETTINGS = {
  // Prediction: a food that moved at least 3% in a month is expected to keep going the same way.
  // It is only sent if this method was right at least 70% of the time before. Otherwise the family gets a swap.
  movedBy: 0.03, trustAt: 0.70, minTries: 10,
  // How often it was right when replayed on past prices. Run ../prediction-test/test_predictions.py to check.
  record: { Rice: { right: 30, tries: 44 }, Garri: { right: 36, tries: 62 } },
  usualRiceToGarri: 2.2,   // World Bank surveyed prices, South South average, 2017 to 2026
  swapAbove: 0.15,         // swap tip when the ratio is at least 15% above usual
  cheaperBy: 0.10,         // market tip when one market is at least 10% cheaper
  roseBy: 0.10             // warning when a food rose at least 10% since last week
};
const naira = n => '₦' + Math.round(n).toLocaleString('en-NG');
const perKg = e => e && e.price > 0 && e.kg > 0 ? e.price / e.kg : null;

// foods: [{name, a:{price,kg}, b:{price,kg}, last, month}]   markets: [nameA, nameB]
// Returns {kind, message, why, checks}. Kinds: predict, swap, market, rise, none, empty.
function decideTip(foods, markets, s = SETTINGS) {
  const rows = foods.map(f => {
    const a = perKg(f.a), b = perKg(f.b), got = [a, b].filter(x => x !== null);
    return { name: f.name, a, b, last: f.last > 0 ? f.last : null, month: f.month > 0 ? f.month : null, avg: got.length ? got.reduce((x, y) => x + y) / got.length : null };
  });
  if (!rows.some(r => r.avg)) return { kind: 'empty', message: '', why: 'Enter at least one price and its size in kg.', checks: [], rows };
  const find = n => rows.find(r => r.name === n) || {}, rice = find('Rice'), garri = find('Garri'), checks = [];

  const guesses = rows.filter(r => r.avg && r.month && s.record[r.name]).map(r => {
    const c = s.record[r.name], rate = c.right / c.tries;
    return { r, pct: r.avg / r.month - 1, rate, sure: c.tries >= s.minTries && rate >= s.trustAt };
  }).filter(g => Math.abs(g.pct) >= s.movedBy).sort((x, y) => y.sure - x.sure || y.rate - x.rate);
  const guess = guesses[0], pc = x => Math.floor(x * 100) + '%';
  checks.push({ name: 'Prediction', hit: !!guess && guess.sure, unsure: !!guess && !guess.sure, text: !guess ? 'Nothing to predict this week.'
    : `${guess.r.name} may keep ${guess.pct > 0 ? 'rising' : 'falling'}. ` + (guess.sure ? `Right ${pc(guess.rate)} of the time before.` : `But this was right only ${pc(guess.rate)} of the time. We need ${pc(s.trustAt)}.`) });

  let swap = null;
  if (rice.avg && garri.avg) {
    const ratio = rice.avg / garri.avg, over = ratio / s.usualRiceToGarri - 1, hit = over >= s.swapAbove - 1e-9;
    checks.push({ name: 'Swap', hit, text: `Rice costs ${ratio.toFixed(1)} times garri. Usual is ${s.usualRiceToGarri}.` });
    if (hit) swap = { save: Math.round((rice.avg - garri.avg) / 50) * 50, ratio };
  } else checks.push({ name: 'Swap', hit: false, text: 'Needs a price for both rice and garri.' });

  const gaps = rows.filter(r => r.a && r.b).map(r => ({ r, low: Math.min(r.a, r.b), high: Math.max(r.a, r.b), at: markets[r.a <= r.b ? 0 : 1] }))
    .map(g => ({ ...g, pct: 1 - g.low / g.high })).sort((x, y) => y.pct - x.pct);
  const gap = gaps[0], gapHit = !!gap && gap.pct >= s.cheaperBy - 1e-9;
  checks.push({ name: 'Cheaper market', hit: gapHit, text: !gap ? 'Needs prices from both markets.' : gap.pct ? `Biggest gap: ${gap.r.name.toLowerCase()}, ${Math.round(gap.pct * 100)}% less at ${gap.at}.` : 'Same prices at both markets.' });

  const rises = rows.filter(r => r.avg && r.last).map(r => ({ r, pct: r.avg / r.last - 1 })).sort((x, y) => y.pct - x.pct);
  const rise = rises[0], riseHit = !!rise && rise.pct >= s.roseBy - 1e-9;
  checks.push({ name: 'Sharp rise', hit: riseHit, text: !rise ? 'Needs last week’s prices.' : rise.pct > 0 ? `Biggest rise: ${rise.r.name.toLowerCase()}, up ${Math.round(rise.pct * 100)}% since last week.` : 'Nothing rose since last week.' });

  if (guess && guess.sure) return { kind: 'predict', checks, rows, message: guess.pct > 0 ? `*${guess.r.name} may cost more soon. If you need it this week, buy it now.*\nThis is a prediction. It can be wrong.` : `*${guess.r.name} may get cheaper soon. Buy only what you need this week.*\nThis is a prediction. It can be wrong.`, why: `${guess.r.name} per kg: ${naira(guess.r.month)} last month, ${naira(guess.r.avg)} now.` };
  if (swap) return { kind: 'swap', checks, rows, message: `Rice is unusually expensive next to garri this week.\n*Swap 1 kg of rice for garri and save about ${naira(swap.save)}.*`, why: `Average per kg: rice ${naira(rice.avg)}, garri ${naira(garri.avg)}.` };
  if (gapHit) return { kind: 'market', checks, rows, message: `*${gap.r.name} is ${naira(gap.high - gap.low)} less per kg at ${gap.at}.*\nCheck your transport cost before you go.`, why: `${gap.r.name} per kg: ${markets[0]} ${naira(gap.r.a)}, ${markets[1]} ${naira(gap.r.b)}.` };
  if (riseHit) return { kind: 'rise', checks, rows, message: `*${rise.r.name} prices jumped this week. Buy only what you need.*`, why: `${rise.r.name} per kg: ${naira(rise.r.last)} last week, ${naira(rise.r.avg)} now.` };
  return { kind: 'none', checks, rows, message: 'No big changes this week. *Buy as normal.*', why: 'No rule was met, so there is no tip.' };
}
function fullMessage(tip, date, example) {
  return `*Food tip, ${date}${example ? ' (example prices)' : ''}*\n${tip.message}\nDid this help? Reply YES or NO.`;
}
if (typeof module !== 'undefined') module.exports = { decideTip, fullMessage, SETTINGS };
