// Shows the content list, or changes it from JSON lines on standard input. See deploy/track.sh.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { openDb } from './db.js';
import { KINDS, STATES, mergeTopic, topics } from './tracker.js';

const db = openDb(join(process.env.DATA_DIR ?? './data', 'site.db')), lines = readFileSync(0, 'utf8').split('\n').filter(l => l.trim());
db.exec('BEGIN'); // all of it or nothing
for (const l of lines) mergeTopic(db, JSON.parse(l));
db.exec('COMMIT');
if (lines.length) console.log(`${lines.length} changed`);
else for (const t of topics(db)) console.log(`${t.name}${t.area && ` (${t.area})`}\n` + Object.entries(t.pieces)
  .map(([k, p]) => `  ${KINDS[k]}: ${p.late ? 'Check that it went out' : STATES[p.status]}${p.at ? ' ' + p.at.slice(0, 16) + 'Z' : ''} ${p.url} ${p.note}`.trimEnd()).join('\n'));
