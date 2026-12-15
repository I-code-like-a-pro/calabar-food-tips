// TEMPORARY STAND-IN BACKEND. The real backend replaces this folder.
// The six calls of the backend contract (bot/src/backend.ts, BACKEND-CONTRACT.md), kept in SQLite.
// The real backend must give the same answers. stand-in-backend/test checks them.
import type { Backend } from '../../bot/src/backend.ts';
import { one, run, type Db, type Delivery, type Family } from './db.ts';
import { latestTip } from './tips.ts';

export function createStandIn(db: Db, clock: () => Date = () => new Date()): Backend {
  const family = (address: string) => one<Family>(db, 'SELECT * FROM families WHERE phone = ?', address);

  return {
    async seen(address) {
      const found = family(address);
      if (found) run(db, 'UPDATE families SET last_wrote_at = ? WHERE id = ?', clock().toISOString(), found.id);
      return { joined: !!found };
    },

    async join(address) {
      if (family(address)) return 'already';
      const at = clock().toISOString();
      run(db, 'INSERT INTO families (phone, joined_at, last_wrote_at) VALUES (?, ?, ?)', address, at, at);
      return 'joined';
    },

    async stop(address) {
      run(db, 'UPDATE bookings SET phone = NULL, address = NULL WHERE address = ?', address);
      const found = family(address);
      if (!found) return 'not-joined';
      run(db, 'UPDATE families SET phone = NULL, stopped_at = ? WHERE id = ?', clock().toISOString(), found.id);
      // WhatsApp's message ids can contain the phone number, so they go too.
      run(db, 'UPDATE deliveries SET whatsapp_id = NULL WHERE family_id = ?', found.id);
      return 'stopped';
    },

    async latestTip(address) {
      const tip = latestTip(db, clock());
      if (!tip) return null;
      const found = family(address);
      // They have now seen it, so they can answer YES or NO, and it is not sent to them twice.
      if (found) run(db, `INSERT INTO deliveries (tip_id, family_id, status) VALUES (?, ?, 'sent')
        ON CONFLICT (tip_id, family_id) DO UPDATE SET status = 'sent', error = NULL`, tip.id, found.id);
      return tip.message;
    },

    async answer(address, answer) {
      const found = family(address);
      const last = found && one<Delivery>(db, "SELECT * FROM deliveries WHERE family_id = ? AND status = 'sent' ORDER BY tip_id DESC LIMIT 1", found.id);
      if (!last) return 'nothing-to-answer';
      if (answer === 'yes') run(db, 'UPDATE deliveries SET helped = 1 WHERE id = ?', last.id);
      else if (answer === 'no') run(db, 'UPDATE deliveries SET helped = 0, changed = NULL WHERE id = ?', last.id);
      else if (last.helped !== 1) return 'yes-first';
      else run(db, 'UPDATE deliveries SET changed = ? WHERE id = ?', answer === 'changed' ? 1 : 0, last.id);
      return 'saved';
    },

    async failed(messageId, error) {
      run(db, "UPDATE deliveries SET status = 'failed', error = ? WHERE whatsapp_id = ?", String(error).slice(0, 200), messageId);
    }
  };
}
