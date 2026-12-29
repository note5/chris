import { DatabaseSync } from 'node:sqlite';
import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';

export function openDb(file) {
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS posts (
      id INTEGER PRIMARY KEY, slug TEXT NOT NULL UNIQUE, title TEXT NOT NULL, summary TEXT NOT NULL DEFAULT '',
      body TEXT NOT NULL DEFAULT '', cover TEXT, published_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS images (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, width INTEGER, height INTEGER, bytes INTEGER, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL, subject TEXT NOT NULL, body TEXT NOT NULL,
      created_at TEXT NOT NULL, read_at TEXT, emailed_at TEXT);
    CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  `);
  return db;
}

const sha = s => createHash('sha256').update(s).digest('hex');

export function setPassword(db, password) {
  const salt = randomBytes(16);
  const value = `${salt.toString('hex')}:${scryptSync(password, salt, 64).toString('hex')}`;
  db.prepare(`INSERT INTO settings VALUES ('password', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(value);
  db.exec('DELETE FROM sessions'); // a new password signs everyone out
}

export function checkPassword(db, password) {
  const row = db.prepare(`SELECT value FROM settings WHERE key = 'password'`).get();
  if (!row) return false;
  const [salt, hash] = row.value.split(':').map(x => Buffer.from(x, 'hex'));
  return timingSafeEqual(scryptSync(password, salt, 64), hash);
}

// Sets the password only when it differs, so sessions survive a restart. Returns whether it changed.
export function usePassword(db, password) {
  if (password.length < 12) throw new Error('ADMIN_PASSWORD needs at least 12 characters.');
  if (checkPassword(db, password)) return false;
  setPassword(db, password);
  return true;
}

export const SESSION_DAYS = 14;
export function newSession(db) {
  const token = randomBytes(32).toString('base64url');
  db.prepare('DELETE FROM sessions WHERE expires < ?').run(Date.now());
  db.prepare('INSERT INTO sessions VALUES (?, ?)').run(sha(token), Date.now() + SESSION_DAYS * 864e5);
  return token;
}
export const validSession = (db, token) =>
  !!token && !!db.prepare('SELECT 1 FROM sessions WHERE hash = ? AND expires > ?').get(sha(token), Date.now());
export const endSession = (db, token) => db.prepare('DELETE FROM sessions WHERE hash = ?').run(sha(token ?? ''));
