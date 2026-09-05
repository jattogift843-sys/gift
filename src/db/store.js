import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config/index.js';

/**
 * Tiny JSON-file document store with a repository-style API.
 * - One file per collection under src/db/data
 * - Atomic writes (write temp file, then rename)
 * - Synchronous on purpose: keeps the data layer trivial to reason about
 *   and the dataset is small (single-server investment ledger).
 */

const DATA_DIR = config.paths.data;

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function fileFor(collection) {
  return path.join(DATA_DIR, `${collection}.json`);
}

let writeSeq = 0;

function readCollection(collection) {
  ensureDir();
  const file = fileFor(collection);
  if (!fs.existsSync(file)) return [];
  const raw = fs.readFileSync(file, 'utf8').trim();
  if (!raw) return [];
  try {
    return JSON.parse(raw);
  } catch (err) {
    // Self-heal instead of crashing the server: keep the bad file for
    // inspection and start this collection empty (it will be re-seeded).
    try {
      fs.renameSync(file, `${file}.corrupt-${Date.now()}`);
      console.error(`[store] "${collection}.json" was corrupt (${err.message}); moved aside and starting empty.`);
    } catch { /* ignore */ }
    return [];
  }
}

function writeCollection(collection, rows) {
  ensureDir();
  const file = fileFor(collection);
  // unique temp name per write so concurrent writers never share a temp file
  writeSeq += 1;
  const tmp = `${file}.${process.pid}.${Date.now()}.${writeSeq}.tmp`;
  const data = JSON.stringify(rows, null, 2);
  try {
    const fd = fs.openSync(tmp, 'w');
    fs.writeSync(fd, data);
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fs.renameSync(tmp, file); // atomic on the same filesystem
  } catch (err) {
    try { fs.unlinkSync(tmp); } catch { /* ignore */ }
    throw err;
  }
}

export class Collection {
  constructor(name) {
    this.name = name;
  }

  all() {
    return readCollection(this.name);
  }

  find(predicate) {
    return this.all().filter(predicate);
  }

  findOne(predicate) {
    return this.all().find(predicate) || null;
  }

  findById(id) {
    return this.findOne((row) => row.id === id);
  }

  insert(doc) {
    const rows = this.all();
    rows.push(doc);
    writeCollection(this.name, rows);
    return doc;
  }

  update(id, patch) {
    const rows = this.all();
    const idx = rows.findIndex((row) => row.id === id);
    if (idx === -1) return null;
    rows[idx] = { ...rows[idx], ...patch, updatedAt: new Date().toISOString() };
    writeCollection(this.name, rows);
    return rows[idx];
  }

  /** Apply a mutation function to every matching row in a single write. */
  updateWhere(predicate, mutate) {
    const rows = this.all();
    let changed = 0;
    for (let i = 0; i < rows.length; i += 1) {
      if (predicate(rows[i])) {
        rows[i] = { ...mutate(rows[i]), updatedAt: new Date().toISOString() };
        changed += 1;
      }
    }
    if (changed) writeCollection(this.name, rows);
    return changed;
  }

  remove(id) {
    const rows = this.all();
    const next = rows.filter((row) => row.id !== id);
    if (next.length === rows.length) return false;
    writeCollection(this.name, next);
    return true;
  }

  count(predicate) {
    return predicate ? this.find(predicate).length : this.all().length;
  }
}

export const db = {
  users: new Collection('users'),
  plans: new Collection('plans'),
  investments: new Collection('investments'),
  transactions: new Collection('transactions'),
  trades: new Collection('trades'),
  referrals: new Collection('referrals'),
  settings: new Collection('settings'),
  notifications: new Collection('notifications'),
  popups: new Collection('popups'),
  testimonials: new Collection('testimonials'),
  kyc: new Collection('kyc'),
  wallets: new Collection('wallets'),
  files: new Collection('files'),
  loginEvents: new Collection('loginEvents'),
  robots: new Collection('robots'),
  emails: new Collection('emails'),
};
