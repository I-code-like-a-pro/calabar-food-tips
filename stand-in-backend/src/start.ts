// TEMPORARY STAND-IN BACKEND. The real backend replaces this folder.
// Used by bot/src/main.ts when BACKEND_URL is empty. Adds the team page, and the six contract calls over HTTP
// (only when BACKEND_KEY is set), so the real backend's developer can try the bot against a working example.
import path from 'node:path';
import type { Config } from '../../bot/src/config.ts';
import type { Answer, Backend } from '../../bot/src/backend.ts';
import type { WhatsApp } from '../../bot/src/whatsapp.ts';
import type { Extra } from '../../bot/src/server.ts';
import { HttpError, type Body, type Route } from '../../bot/src/http.ts';
import { openDb, type Db } from './db.ts';
import { createStandIn } from './standin.ts';
import * as tips from './tips.ts';
import * as bookings from './bookings.ts';
import { RateBook } from '../../model/rates.ts';

const PUBLIC = path.join(import.meta.dirname, '..', 'public');
const ANSWERS: readonly Answer[] = ['yes', 'no', 'changed', 'not-changed'];

function address(body: Body): string {
  if (typeof body.address !== 'string' || !body.address.trim() || body.address.length > 200) throw new HttpError(400, 'Give "address".');
  return body.address;
}

// The contract calls, exactly as the real backend must answer them.
function contractRoutes(backend: Backend): Record<string, Route> {
  return {
    'POST /bot/seen': ({ body }) => backend.seen(address(body)),
    'POST /bot/join': async ({ body }) => ({ result: await backend.join(address(body)) }),
    'POST /bot/stop': async ({ body }) => ({ result: await backend.stop(address(body)) }),
    'POST /bot/latest-tip': async ({ body }) => ({ message: await backend.latestTip(address(body)) }),
    'POST /bot/answer': async ({ body }) => {
      if (!ANSWERS.includes(body.answer as Answer)) throw new HttpError(400, `"answer" must be one of: ${ANSWERS.join(', ')}.`);
      return { result: await backend.answer(address(body), body.answer as Answer) };
    },
    'POST /bot/failed': async ({ body }) => {
      if (typeof body.messageId !== 'string' || typeof body.error !== 'string') throw new HttpError(400, 'Give "messageId" and "error".');
      await backend.failed(body.messageId, body.error);
      return { ok: true };
    }
  };
}

function teamRoutes(config: Config, db: Db, whatsapp: WhatsApp, rates: RateBook = new RateBook()): Record<string, Route> {
  const state = (example: boolean) => ({
    mode: config.mode, examplesAllowed: config.examplesAllowed, foods: tips.FOODS, example, rate: rates.status(),
    ...tips.weekView(db, example), ...tips.results(db, example)
  });
  return {
    'GET /api/state': ({ url }) => state(url.searchParams.get('example') === '1'),
    'POST /api/prices': ({ body }) => {
      tips.savePrices(db, body);
      return state(body.example === true);
    },
    // The real backend would call the bot's POST /send for each family. The stand-in calls the same function directly.
    'POST /api/send': async ({ body }) => {
      const example = body.example === true;
      const result = await tips.sendTip(db, whatsapp, config, { example, message: body.message, checked: body.checked });
      return { result, ...state(example) };
    },
    'POST /api/example': () => {
      tips.loadExample(db);
      return state(true);
    },
    // Demo bookings from the website. /api/invite sends the welcome again if it failed when they booked.
    'GET /api/bookings': () => ({ bookings: bookings.list(db) }),
    'POST /api/invite': async ({ body }) => {
      await bookings.invite(db, whatsapp, body.id);
      return { bookings: bookings.list(db) };
    }
  };
}

// rates: the naira-to-dollar rate for rice's predictions. The backend fetches it from the Central Bank of Nigeria
// every 6 hours, not the bot: the bot only sends and receives WhatsApp messages. Tests pass their own, so they stay offline.
export function start(config: Config, whatsapp: WhatsApp, db: Db = openDb(config.dataDir, config.mode), rates?: RateBook) {
  const backend = createStandIn(db);
  let stopRates = () => {};
  if (!rates) {
    rates = new RateBook(path.join(config.dataDir, 'ngn-usd-daily.json'));
    stopRates = rates.start();
  }
  const book = rates;
  const demo = bookings.demoPhones();
  tips.useRates(() => book.months());
  const extra: Extra = {
    files: {
      '/': path.join(PUBLIC, 'team.html'),
      '/team.js': path.join(PUBLIC, 'team.ts'),
      // The first one-page tip maker, from early in the sprint. Its script loads /model/rules.ts.
      '/tip-page': path.join(import.meta.dirname, '..', '..', 'tip-page', 'index.html'),
      '/tip-page.js': path.join(import.meta.dirname, '..', '..', 'tip-page', 'tip.ts'),
    },
    api: teamRoutes(config, db, whatsapp, book),
    keyApi: { key: config.backendKey, routes: contractRoutes(backend) },
    // The website's "Book a demo" form. Anyone can send it, so the server limits how often.
    // They get the welcome message straight away and join the weekly tips (src/bookings.ts).
    publicApi: {
      'POST /api/book-demo': ({ body }) => {
        const { id, phone } = bookings.book(db, body);
        void bookings.welcome(db, whatsapp, id, new Date(), demo.has(phone));
        return { ok: true };
      }
    },
    isUserError: error => error instanceof tips.UserError
  };
  return { backend, extra, db, close: () => { stopRates(); db.close(); } };
}
