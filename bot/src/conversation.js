// What the bot says back when a family writes to it.
const { latestTip } = require('./tips.js');

const TEXT = {
  welcome: 'Welcome to *Calabar Food Tips*.\nOne free food tip a week, to help your money go further.\n\nReply *JOIN* to start. You can reply *STOP* at any time.\nWe keep your number and your answers, only to run this service.',
  joined: 'You have joined. You will get one tip a week.\n\nReply *TIP* to see the latest tip.\nReply *STOP* to leave.',
  already: 'You have already joined. Reply *TIP* to see the latest tip.',
  stopped: 'You have left, and we have deleted your number. You will get no more tips.\nReply *JOIN* if you want to come back.',
  notJoined: 'You are not on our list, so you will get no tips from us.',
  help: 'You can reply:\n*TIP* to see the latest tip\n*YES* or *NO* to say if it helped\n*STOP* to leave',
  noTip: 'There is no tip yet this week. We will send it when it is ready.',
  nothingToAnswer: 'You have no tip to answer yet. We will send one soon.',
  helped: 'Thank you. Did you buy something different because of the tip?\nReply *1* for yes or *2* for no.',
  notHelped: 'Thank you for telling us. It helps us do better.',
  saved: 'Thank you. We have saved your answer.',
  textOnly: 'Sorry, I can only read text messages. Reply *HELP* to see what you can send.'
};

// Turns a message like "Yes o!" into one command. Longer sentences are not guessed at.
function readCommand(text) {
  const words = String(text || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').trim().split(/\s+/).filter(Boolean);
  if (!words.length || words.length > 4) return 'other';
  if (words.some(w => ['stop', 'leave', 'unsubscribe'].includes(w))) return 'stop';
  const first = words[0];
  if (['join', 'start'].includes(first)) return 'join';
  if (['tip', 'tips'].includes(first)) return 'tip';
  if (['help', 'menu'].includes(first)) return 'help';
  if (words.length <= 2 && ['yes', 'yea', 'yeah', 'y'].includes(first)) return 'yes';
  if (words.length <= 2 && ['no', 'nope', 'n'].includes(first)) return 'no';
  if (words.length === 1 && (first === '1' || first === '2')) return first;
  return 'other';
}

// Saves what the family said and returns the reply. text is null for photos, voice notes and so on.
function reply(db, phone, text, now = new Date()) {
  const at = now.toISOString();
  const family = db.prepare('SELECT * FROM families WHERE phone = ?').get(phone);
  const command = readCommand(text);

  if (!family) {
    if (command === 'stop') return TEXT.notJoined;
    if (command !== 'join') return TEXT.welcome;
    db.prepare('INSERT INTO families (phone, joined_at, last_wrote_at) VALUES (?, ?, ?)').run(phone, at, at);
    return TEXT.joined;
  }

  db.prepare('UPDATE families SET last_wrote_at = ? WHERE id = ?').run(at, family.id);
  if (text === null) return TEXT.textOnly;
  if (command === 'stop') {
    db.prepare('UPDATE families SET phone = NULL, stopped_at = ? WHERE id = ?').run(at, family.id);
    // WhatsApp's message ids can contain the phone number, so they go too.
    db.prepare('UPDATE deliveries SET whatsapp_id = NULL WHERE family_id = ?').run(family.id);
    return TEXT.stopped;
  }
  if (command === 'join') return TEXT.already;

  if (command === 'tip') {
    const tip = latestTip(db, now);
    if (!tip) return TEXT.noTip;
    // They have now seen it, so they can answer YES or NO, and it is not sent to them twice.
    db.prepare(`INSERT INTO deliveries (tip_id, family_id, status) VALUES (?, ?, 'sent')
      ON CONFLICT (tip_id, family_id) DO UPDATE SET status = 'sent', error = NULL`).run(tip.id, family.id);
    return tip.message;
  }

  if (['yes', 'no', '1', '2'].includes(command)) {
    const last = db.prepare("SELECT * FROM deliveries WHERE family_id = ? AND status = 'sent' ORDER BY tip_id DESC LIMIT 1").get(family.id);
    if (!last) return TEXT.nothingToAnswer;
    if (command === 'yes') {
      db.prepare('UPDATE deliveries SET helped = 1 WHERE id = ?').run(last.id);
      return TEXT.helped;
    }
    if (command === 'no') {
      db.prepare('UPDATE deliveries SET helped = 0, changed = NULL WHERE id = ?').run(last.id);
      return TEXT.notHelped;
    }
    if (last.helped !== 1) return TEXT.help;
    db.prepare('UPDATE deliveries SET changed = ? WHERE id = ?').run(command === '1' ? 1 : 0, last.id);
    return TEXT.saved;
  }
  return TEXT.help;
}

module.exports = { reply, readCommand, TEXT };
