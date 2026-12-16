// TEMPORARY STAND-IN BACKEND. The real backend replaces this folder.
// Demo bookings from the website's form, and the one WhatsApp invitation a team member sends to each.
// Nobody is messaged until a person presses "Send invitation", so a stranger's number typed on the form gets nothing by itself.
import { many, one, run, type Booking, type Db } from './db.ts';
import { UserError } from './tips.ts';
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

export function book(db: Db, body: Record<string, unknown>, now: Date = new Date()): { ok: true } {
  const name = typeof body.name === 'string' ? body.name.trim().replace(/\s+/g, ' ') : '';
  if (name.length < 2 || name.length > 80 || /[\u0000-\u001f<>]/.test(name)) throw new UserError('Please enter your name.');
  const phone = normalisePhone(body.phone);
  if (!phone) throw new UserError('Please enter a Nigerian mobile number, like 0803 123 4567.');
  // Booking twice keeps one row. The answer is the same either way, so the form never reveals who has booked.
  run(db, 'INSERT INTO bookings (name, phone, booked_at) VALUES (?, ?, ?) ON CONFLICT (phone) DO UPDATE SET name = excluded.name',
    name, phone, now.toISOString());
  return { ok: true };
}

// What the team page shows: names, and only the last 3 digits of each number.
export function list(db: Db) {
  return many<Booking>(db, 'SELECT * FROM bookings WHERE phone IS NOT NULL ORDER BY id DESC LIMIT 50').map(b => ({
    id: b.id, name: b.name, phoneEnd: (b.phone || '').slice(-3), booked: b.booked_at.slice(0, 10), invited: b.invited_at?.slice(0, 10) || null
  }));
}

export const invitation = (name: string) => `Hello ${name.split(' ')[0]}. Thank you for booking a Cort demo.
Cort sends one free food tip a week on WhatsApp, to help your family afford the food it needs.
Reply JOIN to start. Reply STOP and we delete your number.`;

export async function invite(db: Db, whatsapp: Pick<WhatsApp, 'sendTip' | 'status'>, id: unknown, now: Date = new Date()) {
  const booking = typeof id === 'number' ? one<Booking>(db, 'SELECT * FROM bookings WHERE id = ? AND phone IS NOT NULL', id) : undefined;
  if (!booking || !booking.phone) throw new UserError('That booking is gone.');
  if (booking.invited_at) throw new UserError(`${booking.name} was already invited.`);
  const address = addressFor(whatsapp, booking.phone);
  if (!address) throw new UserError('That number cannot get WhatsApp messages.');
  // They have never written to the bot, so with Meta this goes out as an approved template.
  await whatsapp.sendTip(address, invitation(booking.name), new Date(0).toISOString());
  run(db, 'UPDATE bookings SET invited_at = ?, address = ? WHERE id = ?', now.toISOString(), address, booking.id);
  return { ok: true };
}
