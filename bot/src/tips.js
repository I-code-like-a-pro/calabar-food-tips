// Weekly prices, the tip they lead to, and sending it. The tip rules themselves are in tip-page/rules.js.
const { decideTip, fullMessage } = require('../../tip-page/rules.js');
const { together } = require('./db.js');

const FOODS = ['Rice', 'Garri', 'Beans', 'Yam', 'Onions'];
const DAY = 24 * 60 * 60 * 1000;
const TIP_LASTS = 8 * DAY;

class UserError extends Error {}

// The date in Calabar, whatever country the server is in.
const calabarDate = now => new Date(now).toLocaleDateString('en-CA', { timeZone: 'Africa/Lagos' });
function weekOf(now) {
  const day = new Date(calabarDate(now) + 'T00:00:00Z');
  day.setUTCDate(day.getUTCDate() - (day.getUTCDay() + 6) % 7);
  return day.toISOString().slice(0, 10);
}
const weeksBefore = (week, count) => new Date(Date.parse(week + 'T00:00:00Z') - count * 7 * DAY).toISOString().slice(0, 10);
const longDate = now => new Date(now).toLocaleDateString('en-GB', { timeZone: 'Africa/Lagos', day: 'numeric', month: 'long', year: 'numeric' });

function pricesFor(db, week, example) {
  return db.prepare('SELECT slot, market, food, price, kg FROM prices WHERE week = ? AND example = ?').all(week, +example);
}

// Average naira per kg of each food in one week, e.g. {Rice: 2400}
function averages(rows) {
  const result = {};
  for (const food of FOODS) {
    const perKg = rows.filter(r => r.food === food).map(r => r.price / r.kg);
    if (perKg.length) result[food] = perKg.reduce((a, b) => a + b) / perKg.length;
  }
  return result;
}

function checkPrices(input) {
  const markets = input?.markets;
  if (!Array.isArray(markets) || markets.length !== 2 || markets.some(m => typeof m !== 'string' || !m.trim() || m.length > 40)) throw new UserError('Give both markets a name of up to 40 letters.');
  const names = markets.map(m => m.trim());
  if (names[0].toLowerCase() === names[1].toLowerCase()) throw new UserError('The two markets need different names.');
  if (!Array.isArray(input.prices)) throw new UserError('No prices were sent.');
  const used = new Set();
  const rows = input.prices.map(({ slot, food, price, kg } = {}) => {
    if ((slot !== 0 && slot !== 1) || !FOODS.includes(food)) throw new UserError('Unknown food or market.');
    const where = `${food} at ${names[slot]}`;
    if (used.has(slot + food)) throw new UserError(`${where} was entered twice.`);
    used.add(slot + food);
    if (!Number.isFinite(price) || price <= 0 || price > 1000000) throw new UserError(`${where}: enter a price between ₦1 and ₦1,000,000.`);
    if (!Number.isFinite(kg) || kg <= 0 || kg > 200) throw new UserError(`${where}: enter a size between 0 and 200 kg.`);
    return { slot, market: names[slot], food, price, kg };
  });
  if (!rows.length) throw new UserError('Enter at least one price and its size in kg.');
  return rows;
}

// Points out numbers that look like typing mistakes. A person decides.
function warnings(rows, lastWeek) {
  const found = [];
  for (const food of FOODS) {
    const perKg = rows.filter(r => r.food === food).map(r => r.price / r.kg);
    if (perKg.length === 2 && Math.max(...perKg) > 1.5 * Math.min(...perKg)) found.push(`${food} is very different at the two markets. Check the price and kg.`);
    const now = averages(rows)[food], before = lastWeek[food];
    if (now && before && (now > 1.5 * before || before > 1.5 * now)) found.push(`${food} is very different from last week. Check the price and kg.`);
  }
  return found;
}

const sentTip = (db, week, example) => db.prepare('SELECT * FROM tips WHERE week = ? AND example = ?').get(week, +example);

function savePrices(db, input, now = new Date()) {
  const example = input?.example === true, week = weekOf(now), rows = checkPrices(input);
  if (sentTip(db, week, example)) throw new UserError('This week’s tip has gone out, so its prices are locked.');
  together(db, () => {
    db.prepare('DELETE FROM prices WHERE week = ? AND example = ?').run(week, +example);
    const add = db.prepare('INSERT INTO prices (week, example, slot, market, food, price, kg) VALUES (?, ?, ?, ?, ?, ?, ?)');
    for (const r of rows) add.run(week, +example, r.slot, r.market, r.food, r.price, r.kg);
  });
}

// Everything known about this week: prices, the two comparisons, and the tip. Last week and last month fill in by themselves.
function weekView(db, example, now = new Date()) {
  const week = weekOf(now), rows = pricesFor(db, week, example);
  const lastWeek = averages(pricesFor(db, weeksBefore(week, 1), example));
  const lastMonth = averages(pricesFor(db, weeksBefore(week, 4), example));
  const sent = sentTip(db, week, example);
  let tip = null;
  if (rows.length) {
    const markets = [0, 1].map(slot => rows.find(r => r.slot === slot)?.market || 'Other market');
    const at = (food, slot) => rows.find(r => r.food === food && r.slot === slot) || {};
    const decided = decideTip(FOODS.map(name => ({ name, a: at(name, 0), b: at(name, 1), last: lastWeek[name], month: lastMonth[name] })), markets);
    tip = { kind: decided.kind, checks: decided.checks, why: decided.why, message: sent ? sent.message : fullMessage(decided, longDate(now), example), warnings: warnings(rows, lastWeek) };
  }
  return { week, rows, lastWeek, lastMonth, tip, sentAt: sent?.sent_at || null };
}

// The newest tip that has gone out, if it is still fresh. Real tips win over examples.
function latestTip(db, now = new Date()) {
  return db.prepare('SELECT * FROM tips WHERE sent_at >= ? ORDER BY example, id DESC LIMIT 1').get(new Date(+now - TIP_LASTS).toISOString());
}

let sendingNow = false;

// Sends this week's tip to every family that has not had it. Pressing it again only retries the ones that failed.
async function sendTip(db, whatsapp, config, { example, message, checked }, now = new Date()) {
  if (checked !== true) throw new UserError('A person must check the tip first.');
  if (example && !config.examplesAllowed) throw new UserError('Example prices cannot be sent to real families.');
  const view = weekView(db, example, now);
  if (!view.tip) throw new UserError('Enter and save this week’s prices first.');
  if (message !== view.tip.message) throw new UserError('The tip has changed since you checked it. Read it again.');
  if (sendingNow) throw new UserError('The tip is already being sent.');
  const waiting = () => db.prepare(`SELECT f.* FROM families f WHERE f.phone IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM deliveries d JOIN tips t ON t.id = d.tip_id WHERE d.family_id = f.id AND t.week = ? AND t.example = ? AND d.status != 'failed')`).all(view.week, +example);
  const families = waiting();
  if (!families.length) throw new UserError(view.sentAt ? 'Every family already has this week’s tip.' : 'No family has joined yet.');

  sendingNow = true;
  try {
    db.prepare('INSERT OR IGNORE INTO tips (week, example, kind, message, why, sent_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(view.week, +example, view.tip.kind, view.tip.message, view.tip.why, now.toISOString());
    const tip = sentTip(db, view.week, example);
    let sent = 0, failed = 0, problem = null;
    for (const { id } of families) {
      // Read again: the family may have replied STOP while the others were being sent.
      const family = db.prepare('SELECT * FROM families WHERE id = ? AND phone IS NOT NULL').get(id);
      if (!family) continue;
      db.prepare(`INSERT INTO deliveries (tip_id, family_id, status) VALUES (?, ?, 'sending')
        ON CONFLICT (tip_id, family_id) DO UPDATE SET status = 'sending', error = NULL`).run(tip.id, id);
      const save = db.prepare('UPDATE deliveries SET status = ?, whatsapp_id = ?, error = ? WHERE tip_id = ? AND family_id = ?');
      try {
        const whatsappId = await whatsapp.sendTip(family.phone, tip.message, family.last_wrote_at);
        save.run('sent', whatsappId || null, null, tip.id, id);
        sent++;
      } catch (error) {
        save.run('failed', null, String(error.message).slice(0, 200), tip.id, id);
        failed++;
        problem = String(error.message).slice(0, 200);
      }
    }
    // Nobody got it, so the prices are not locked and the team can fix the problem.
    if (!sent) together(db, () => {
      if (!db.prepare("SELECT 1 FROM deliveries WHERE tip_id = ? AND status = 'sent'").get(tip.id)) db.prepare('DELETE FROM tips WHERE id = ?').run(tip.id);
    });
    return { sent, failed, problem };
  } finally {
    sendingNow = false;
  }
}

// Counts for the team page. It never includes phone numbers.
function results(db, example) {
  const families = db.prepare('SELECT id, joined_at, stopped_at FROM families ORDER BY id').all();
  const tips = db.prepare(`SELECT t.week, t.kind, t.message, t.sent_at,
      COUNT(CASE WHEN d.status = 'sent' THEN 1 END) AS sent, COUNT(CASE WHEN d.status = 'failed' THEN 1 END) AS failed,
      COUNT(CASE WHEN d.helped = 1 THEN 1 END) AS yes, COUNT(CASE WHEN d.helped = 0 THEN 1 END) AS no,
      COUNT(CASE WHEN d.changed = 1 THEN 1 END) AS changed, MAX(d.error) AS error
    FROM tips t LEFT JOIN deliveries d ON d.tip_id = t.id WHERE t.example = ? GROUP BY t.id ORDER BY t.id DESC LIMIT 12`).all(+example);
  return { families: families.map(f => ({ name: `Family ${f.id}`, joined: f.joined_at.slice(0, 10), active: !f.stopped_at })), tips };
}

// Made-up prices for four weeks ago, last week and this week, so the page can be shown before real prices exist.
function loadExample(db, now = new Date()) {
  const week = weekOf(now), markets = ['Watt Market', 'Marian Market'];
  const sets = [[weeksBefore(week, 4), [[2250, 930, 1580, 1090, 1270], [2250, 930, 1580, 1090, 1270]], [1, 1, 1, 1, 1]],
    [weeksBefore(week, 1), [[2400, 940, 1600, 1100, 1290], [2400, 940, 1600, 1100, 1290]], [1, 1, 1, 1, 1]],
    [week, [[9800, 3800, 3200, 2200, 1300], [10000, 3880, 3260, 2240, 1340]], [4, 4, 2, 2, 1]]];
  together(db, () => {
    db.exec('DELETE FROM tips WHERE example = 1; DELETE FROM prices WHERE example = 1;');
    const add = db.prepare('INSERT INTO prices (week, example, slot, market, food, price, kg) VALUES (?, 1, ?, ?, ?, ?, ?)');
    for (const [when, bySlot, kg] of sets) bySlot.forEach((list, slot) => list.forEach((price, i) => add.run(when, slot, markets[slot], FOODS[i], price, kg[i])));
  });
}

module.exports = { FOODS, UserError, weekOf, weeksBefore, savePrices, weekView, latestTip, sendTip, results, loadExample };
