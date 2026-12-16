// TEMPORARY STAND-IN BACKEND. The real backend replaces this folder.
// Demo bookings from the website's form. As soon as someone books, they get a welcome message on WhatsApp,
// join the weekly tips, and get this week's tip if it has been sent. Each number gets this once, ever, except the
// team's demo numbers (DEMO_PHONES); STOP deletes it. The server limits how often
// one computer can book (bot/src/server.ts), so the form cannot be used to message many numbers.
// If WhatsApp is not linked when they book, the team page shows a "Send welcome" button to try again.
import { many, one, run, type Booking, type Db, type Family } from './db.ts';
import { latestTip, UserError, weekView } from './tips.ts';
import { addressFor, type WhatsApp } from '../../bot/src/whatsapp.ts';

// "0803 123 4567", "+234 803 123 4567" or "2348031234567" -> "+2348031234567". Null if it is not a Nigerian mobile number.
export function normalisePhone(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 40) return null;
  let digits = value.replace(/[\s()-]/g, '');
  if (!/^\+?\d+$/.test(digits)) return null;
  digits = digits.replace(/^\+/, '');
  if (digits.startsWith('0')) digits = '234' + digits.slice(1);
  return /^234[789][01]\d{8}$/.test(digits) ? '+' + digits : null;
}

// Saves the booking and gives its id. The website gets only { ok: true }, so the form never reveals who has booked.
export function book(db: Db, body: Record<string, unknown>, now: Date = new Date()): { id: number; phone: string } {
  const name = typeof body.name === 'string' ? body.name.trim().replace(/\s+/g, ' ') : '';
  if (name.length < 2 || name.length > 80 || /[\u0000-\u001f<>]/.test(name)) throw new UserError('Please enter your name.');
  const phone = normalisePhone(body.phone);
  if (!phone) throw new UserError('Please enter a Nigerian mobile number, like 0803 123 4567.');
  // Booking twice keeps one row.
  run(db, 'INSERT INTO bookings (name, phone, booked_at) VALUES (?, ?, ?) ON CONFLICT (phone) DO UPDATE SET name = excluded.name',
    name, phone, now.toISOString());
  return { id: one<Booking>(db, 'SELECT * FROM bookings WHERE phone = ?', phone)!.id, phone };
}

// What the team page shows: names, and only the last 3 digits of each number.
export function list(db: Db) {
  return many<Booking>(db, 'SELECT * FROM bookings WHERE phone IS NOT NULL ORDER BY id DESC LIMIT 50').map(b => ({
    id: b.id, name: b.name, phoneEnd: (b.phone || '').slice(-3), booked: b.booked_at.slice(0, 10), invited: b.invited_at?.slice(0, 10) || null
  }));
}

export const invitation = (name: string) => `Hello ${name.split(' ')[0]} 👋 Thanks for booking a demo with *Cort*!
You'll now get one free food tip every week, right here on WhatsApp, to help your family afford the food it needs.
Reply *TIP* any time to see the latest tip. Reply *STOP* and we delete your number.`;

// The team's own numbers for showing Cort, from DEMO_PHONES on the host (commas between numbers). Kept out of the
// code because the code is public. A demo number gets the welcome and a tip every time it books, not just once,
// so the team can show it again and again.
export function demoPhones(env: Record<string, string | undefined> = process.env): Set<string> {
  return new Set((env.DEMO_PHONES || '').split(',').map(normalisePhone).filter((p): p is string => !!p));
}

// Sends the welcome, adds them to the families who get the weekly tip, then sends this week's tip.
export async function invite(db: Db, whatsapp: Pick<WhatsApp, 'sendTip' | 'status'>, id: unknown, now: Date = new Date(), demo = false) {
  const booking = typeof id === 'number' ? one<Booking>(db, 'SELECT * FROM bookings WHERE id = ? AND phone IS NOT NULL', id) : undefined;
  if (!booking || !booking.phone) throw new UserError('That booking is gone.');
  if (booking.invited_at && !demo) throw new UserError(`${booking.name} already has the welcome message.`);
  const address = addressFor(whatsapp, booking.phone);
  if (!address) throw new UserError('That number cannot get WhatsApp messages.');
  // They have never written to the bot, so with Meta this goes out as an approved template.
  await whatsapp.sendTip(address, invitation(booking.name), NEVER_WROTE);
  const at = now.toISOString();
  run(db, 'UPDATE bookings SET invited_at = ?, address = ? WHERE id = ?', at, address, booking.id);
  run(db, 'INSERT INTO families (phone, joined_at, last_wrote_at) VALUES (?, ?, ?) ON CONFLICT (phone) DO NOTHING', address, at, at);
  try {
    await sendLatestTip(db, whatsapp, address, now, demo);
  } catch (error) {
    // They are welcomed and joined; they get next week's tip, or this one if they reply TIP.
    console.warn(`Booking ${booking.id}: welcomed, but this week's tip was not sent (${error instanceof Error ? error.message : error}).`);
  }
  return { ok: true };
}

const NEVER_WROTE = new Date(0).toISOString();

// So a new family sees a real tip straight away, not only a welcome: this week's tip, the one the other families got.
// It is saved as delivered, so their YES or NO is counted. If no tip has been sent yet, they get it with everyone else,
// except a demo number: it gets the tip on the team page now, unsent, so the team can show it at any time.
async function sendLatestTip(db: Db, whatsapp: Pick<WhatsApp, 'sendTip'>, address: string, now: Date, demo: boolean): Promise<void> {
  const family = one<Family>(db, 'SELECT * FROM families WHERE phone = ?', address);
  if (!family) return;
  const tip = latestTip(db, now);
  if (tip) {
    const whatsappId = await whatsapp.sendTip(address, tip.message, NEVER_WROTE);
    run(db, `INSERT INTO deliveries (tip_id, family_id, status, whatsapp_id) VALUES (?, ?, 'sent', ?)
      ON CONFLICT (tip_id, family_id) DO UPDATE SET status = 'sent', whatsapp_id = excluded.whatsapp_id, error = NULL`, tip.id, family.id, whatsappId || null);
  } else if (demo) {
    const draft = weekView(db, false, now).tip;
    if (draft) await whatsapp.sendTip(address, draft.message, NEVER_WROTE);
  }
}

// Called right after someone books: sends the welcome without making the form wait for WhatsApp.
// Booking again does not send it twice, except for a demo number. If it fails, the team page offers "Send welcome".
const sending = new Set<number>(); // two quick bookings of one number still send one welcome
export function welcome(db: Db, whatsapp: Pick<WhatsApp, 'sendTip' | 'status'>, id: number, now: Date = new Date(), demo = false): Promise<void> {
  if (sending.has(id) || (!demo && one<Booking>(db, 'SELECT * FROM bookings WHERE id = ?', id)?.invited_at)) return Promise.resolve();
  sending.add(id);
  return invite(db, whatsapp, id, now, demo).then(() => {}, error => {
    console.warn(`Booking ${id}: the welcome message was not sent (${error instanceof Error ? error.message : error}). Press "Send welcome" on the team page to try again.`);
  }).finally(() => sending.delete(id));
}
