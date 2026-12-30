// Sets the editor's sign-in from {"user", "password", "email"} on standard input (deploy/deploy.sh sends them from .env).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { openDb, useLogin } from './db.js';

try {
  const { user, password, email } = JSON.parse(readFileSync(0, 'utf8'));
  console.log(useLogin(openDb(join(process.env.DATA_DIR ?? './data', 'site.db')), user, password, email) ? 'Sign-in changed. Everyone is signed out.' : 'Sign-in unchanged (.env is the same as last time).');
} catch (e) { console.error(e.message); process.exit(1); }
