// Storage: one small SQLite file. Phone numbers live only in the "families" table.
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS families (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  phone TEXT UNIQUE,              -- emptied when a family stops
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
CREATE TABLE IF NOT EXISTS seen_messages (id TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS test_chat (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  phone TEXT NOT NULL,
  from_bot INTEGER NOT NULL,
  text TEXT NOT NULL
);`;

// Test and live data are kept apart, so pretend families can never be sent real messages.
function openDb(dataDir, mode = 'test') {
  let file = ':memory:';
  if (dataDir !== ':memory:') {
    fs.mkdirSync(dataDir, { recursive: true });
    file = path.join(dataDir, `food-tips-${mode}.db`);
  }
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;' + SCHEMA);
  return db;
}

// Runs several changes together: either all of them are saved, or none.
function together(db, work) {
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

module.exports = { openDb, together };
