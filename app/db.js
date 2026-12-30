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
    CREATE TABLE IF NOT EXISTS passkeys (
      id TEXT PRIMARY KEY, public_key BLOB NOT NULL, counter INTEGER NOT NULL, name TEXT NOT NULL, created_at TEXT NOT NULL, used_at TEXT);
    CREATE TABLE IF NOT EXISTS topics (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, area TEXT NOT NULL DEFAULT '', post_id INTEGER, pieces TEXT NOT NULL DEFAULT '{}');
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  `);
  return db;
}

const sha = s => createHash('sha256').update(s).digest('hex');

const put = (db, key, value) => db.prepare('INSERT INTO settings VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value);
const get = (db, key) => db.prepare('SELECT value FROM settings WHERE key = ?').get(key)?.value;
const plain = user => user.trim().toLowerCase();

// Sets the username and password only when they differ, so sessions survive a restart. Returns whether they changed.
export function useLogin(db, user, password, email = '') {
  if (!plain(user) || user.includes(':')) throw new Error('ADMIN_USER is missing or has a ":" in it.');
  if (password.length < 12) throw new Error('ADMIN_PASSWORD needs at least 12 characters.');
  put(db, 'email', plain(email)); // sign-in codes go here
  if (checkLogin(db, user, password)) return false;
  const salt = randomBytes(16);
  put(db, 'user', plain(user));
  put(db, 'password', `${salt.toString('hex')}:${scryptSync(password, salt, 64).toString('hex')}`);
  db.exec('DELETE FROM sessions'); // a new sign-in signs everyone out
  return true;
}

export const loginEmail = db => get(db, 'email') ?? '';

// `user` can be the username or the email address
export function checkLogin(db, user, password) {
  const name = get(db, 'user'), stored = get(db, 'password');
  if (!name || !stored) return false;
  const [salt, hash] = stored.split(':').map(x => Buffer.from(x, 'hex'));
  const right = timingSafeEqual(scryptSync(password, salt, 64), hash); // also done for a wrong name, so the time tells nothing
  return [name, loginEmail(db)].includes(plain(user) || '-') && right;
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
