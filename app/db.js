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

const hash = (secret, salt = randomBytes(16)) => `${salt.toString('hex')}:${scryptSync(secret, salt, 64).toString('hex')}`;
const matches = (secret, stored) => timingSafeEqual(Buffer.from(hash(secret, Buffer.from(stored.split(':')[0], 'hex'))), Buffer.from(stored));

export const SHORTEST = 12;
export function setPassword(db, password) {
  if (typeof password !== 'string' || password.length < SHORTEST || password.length > 500) throw new Error(`A password needs at least ${SHORTEST} characters.`);
  put(db, 'password', hash(password));
  db.exec('DELETE FROM sessions'); // a new password signs everyone out
}

// Takes the username and password from .env, but only when .env itself has changed since the last time.
// So a restart keeps the sessions, and a deploy keeps a password that was set in the editor. Returns whether they changed.
export function useLogin(db, user, password, email = '') {
  if (!plain(user) || user.includes(':')) throw new Error('ADMIN_USER is missing or has a ":" in it.');
  if (password.length < SHORTEST) throw new Error(`ADMIN_PASSWORD needs at least ${SHORTEST} characters.`);
  put(db, 'email', plain(email)); // sign-in codes go here
  const env = `${plain(user)}:${password}`, last = get(db, 'from_env');
  if (last && matches(env, last)) return false;
  const same = checkLogin(db, user, password);
  if (!same) { put(db, 'user', plain(user)); setPassword(db, password); }
  put(db, 'from_env', hash(env));
  return !same;
}

export const loginEmail = db => get(db, 'email') ?? '';

// `user` can be the username or the email address
export function checkLogin(db, user, password) {
  const name = get(db, 'user'), stored = get(db, 'password');
  if (!name || !stored) return false;
  const right = matches(password, stored); // also done for a wrong name, so the time tells nothing
  return isUser(db, user) && right;
}
export const checkPassword = (db, password) => typeof password === 'string' && password.length <= 500 && checkLogin(db, get(db, 'user') ?? '', password);
export const isUser = (db, user) => [get(db, 'user'), loginEmail(db)].includes(plain(user) || '-');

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
