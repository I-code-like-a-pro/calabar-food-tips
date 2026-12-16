// TEMPORARY STAND-IN BACKEND. The real backend replaces this folder.
// Storage: one small SQLite file. Phone numbers live only in the "families" and "bookings" tables.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';

export type Db = DatabaseSync;

export type Booking = { id: number; name: string; phone: string | null; booked_at: string; invited_at: string | null; address: string | null };
export type Family = { id: number; phone: string | null; joined_at: string; stopped_at: string | null; last_wrote_at: string };
export type PriceRow = { slot: number; market: string; food: string; price: number; kg: number };
export type Tip = { id: number; week: string; example: number; kind: string; message: string; why: string; sent_at: string };
export type Delivery = {
  id: number; tip_id: number; family_id: number; status: 'sending' | 'sent' | 'failed';
  whatsapp_id: string | null; error: string | null; helped: number | null; changed: number | null;
};

const SCHEMA = `
-- People who booked a demo on the website. The number is deleted if they reply STOP.
CREATE TABLE IF NOT EXISTS bookings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  phone TEXT UNIQUE,              -- as typed on the form, e.g. +2348031234567
  address TEXT,                   -- the WhatsApp address the welcome message went to
  booked_at TEXT NOT NULL,
  invited_at TEXT
);
CREATE TABLE IF NOT EXISTS families (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  phone TEXT UNIQUE,              -- the WhatsApp address. Emptied when a family stops
  joined_at TEXT NOT NULL,
  stopped_at TEXT,
  last_wrote_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS prices (
  week TEXT NOT NULL,             -- the Monday, e.g. 2026-12-14
  example INTEGER NOT NULL,       -- 1 = made-up prices. Never mixed with real ones
  slot INTEGER NOT NULL,          -- 0 = first market, 1 = second market
  market TEXT NOT NULL,
  food TEXT NOT NULL,
  price REAL NOT NULL,
  kg REAL NOT NULL,
  PRIMARY KEY (week, example, slot, food)
);
CREATE TABLE IF NOT EXISTS tips (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  week TEXT NOT NULL,
  example INTEGER NOT NULL,
  kind TEXT NOT NULL,
  message TEXT NOT NULL,
  why TEXT NOT NULL,
  sent_at TEXT NOT NULL,
  UNIQUE (week, example)
);
CREATE TABLE IF NOT EXISTS deliveries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tip_id INTEGER NOT NULL REFERENCES tips(id) ON DELETE CASCADE,
  family_id INTEGER NOT NULL REFERENCES families(id),
  status TEXT NOT NULL,           -- sending, sent or failed
  whatsapp_id TEXT,
  error TEXT,
  helped INTEGER,                 -- 1 = YES, 0 = NO
  changed INTEGER,                -- 1 = bought something different because of the tip
  UNIQUE (tip_id, family_id)
);
`;

// Test and live data are kept apart, so pretend families can never be sent real messages.
export function openDb(dataDir: string, mode: string = 'test'): Db {
  let file = ':memory:';
  if (dataDir !== ':memory:') {
    fs.mkdirSync(dataDir, { recursive: true });
    file = path.join(dataDir, `stand-in-${mode}.db`);
  }
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;' + SCHEMA);
  return db;
}

// One row, or undefined. T says what the row holds.
export function one<T>(db: Db, sql: string, ...params: SQLInputValue[]): T | undefined {
  return db.prepare(sql).get(...params) as unknown as T | undefined;
}

export function many<T>(db: Db, sql: string, ...params: SQLInputValue[]): T[] {
  return db.prepare(sql).all(...params) as unknown as T[];
}

export function run(db: Db, sql: string, ...params: SQLInputValue[]) {
  return db.prepare(sql).run(...params);
}

// Runs several changes together: either all of them are saved, or none.
export function together<T>(db: Db, work: () => T): T {
  db.exec('BEGIN');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
