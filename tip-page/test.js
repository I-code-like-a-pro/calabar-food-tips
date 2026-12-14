// Run: node test.js
const assert = require('node:assert'), { decideTip, fullMessage } = require('./rules.js'), M = ['Watt Market', 'Marian Market'];
const food = (name, ap, ak, bp, bk, last) => ({ name, a: { price: ap, kg: ak }, b: { price: bp, kg: bk }, last });
const rest = [food('Beans', 3200, 2, 3260, 2, 1600), food('Yam', 2200, 2, 2240, 2, 1100), food('Onions', 1300, 1, 1340, 1, 1290)];
let t = decideTip([food('Rice', 9800, 4, 10000, 4, 2400), food('Garri', 3800, 4, 3880, 4, 940), ...rest], M);
assert.equal(t.kind, 'swap'); assert.match(t.message, /save about ₦1,500/);
t = decideTip([food('Rice', 8400, 4, 8480, 4, 2100), food('Garri', 3800, 4, 3880, 4, 940), ...rest], M); assert.equal(t.kind, 'none');
t = decideTip([food('Rice', 8400, 4, 8480, 4, 2100), food('Garri', 3800, 4, 3200, 4, 940), ...rest], M); assert.equal(t.kind, 'market'); assert.match(t.message, /Garri is ₦150 less per kg at Marian/);
t = decideTip([food('Rice', 8400, 4, 8480, 4, 2100), food('Garri', 3800, 4, 3880, 4, 940), ...rest.slice(0, 2), food('Onions', 1500, 1, 1540, 1, 1290)], M); assert.equal(t.kind, 'rise');
t = decideTip([food('Rice', 2264, 1, 0, 0, 0), food('Garri', 944, 1, 0, 0, 0)], M); assert.equal(t.kind, 'none', 'May 2026 regional prices must stay silent');
assert.equal(decideTip([food('Rice', 253, 1), food('Garri', 100, 1)].map(f => ({ ...f, b: {} })), M).kind, 'swap', 'exactly 15% counts');
assert.equal(decideTip([food('Rice', 252, 1), food('Garri', 100, 1)].map(f => ({ ...f, b: {} })), M).kind, 'none');
assert.equal(decideTip([food('Rice', 9800, 0, 0, 0)], M).kind, 'empty', 'a price without a size is ignored');
assert.match(fullMessage({ message: 'x' }, '14 December 2026', true), /example prices/); 
// Prediction first, but only when its record earns it. Otherwise the swap.
const { SETTINGS } = require('./rules.js'), up = (f, month) => ({ ...f, month }), now = [up(food('Rice', 9800, 4, 10000, 4, 2400), 2250), food('Garri', 3800, 4, 3880, 4, 940), ...rest];
t = decideTip(now, M); assert.equal(t.kind, 'swap', 'unsure prediction falls back to the swap'); assert.ok(t.checks[0].unsure); assert.match(t.checks[0].text, /rising.*only 68%.*need 70%/);
const trusted = { ...SETTINGS, record: { Rice: { right: 35, tries: 50 } } };
t = decideTip(now, M, trusted); assert.equal(t.kind, 'predict', 'exactly 70% is enough'); assert.match(t.message, /may cost more/); assert.doesNotMatch(t.message, /stock up/i);
t = decideTip([up(now[0], 2600), ...now.slice(1)], M, trusted); assert.match(t.message, /may get cheaper/);
t = decideTip(now, M, { ...SETTINGS, record: { Rice: { right: 9, tries: 9 } } }); assert.equal(t.kind, 'swap', 'too few tries is not trusted');
t = decideTip([up(now[0], 2450), ...now.slice(1)], M, trusted); assert.equal(t.kind, 'swap', 'a small move is not predicted');
t = decideTip([up(now[0], 0), now[1], up(food('Onions', 1500, 1, 1540, 1, 1500), 1000)], M, trusted); assert.equal(t.kind, 'swap', 'no record means no prediction');
console.log('all checks passed');
