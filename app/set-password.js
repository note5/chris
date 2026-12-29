// Sets the admin password from standard input: node app/set-password.js < file
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { openDb, setPassword } from './db.js';

const password = readFileSync(0, 'utf8').trim();
if (password.length < 12) { console.error('Use at least 12 characters.'); process.exit(1); }
setPassword(openDb(join(process.env.DATA_DIR ?? './data', 'site.db')), password);
console.log('Password set. Everyone is signed out.');
