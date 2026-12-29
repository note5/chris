// Sets the admin password from standard input. deploy/deploy.sh sends ADMIN_PASSWORD from .env here.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { openDb, usePassword } from './db.js';

try {
  const changed = usePassword(openDb(join(process.env.DATA_DIR ?? './data', 'site.db')), readFileSync(0, 'utf8').trim());
  console.log(changed ? 'Admin password changed. Everyone is signed out.' : 'Admin password unchanged.');
} catch (e) { console.error(e.message); process.exit(1); }
