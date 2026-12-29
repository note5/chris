// Adds Markdown files as drafts: node app/import-draft.js drafts/*.md. The first lines are "title: ..." and "summary: ...".
import { readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { openDb } from './db.js';

const db = openDb(join(process.env.DATA_DIR ?? './data', 'site.db')), t = new Date().toISOString();
for (const f of process.argv.slice(2)) {
  const [, title, summary, body] = readFileSync(f, 'utf8').match(/^title: (.+)\nsummary: (.+)\n\n([\s\S]*)$/);
  const r = db.prepare('INSERT INTO posts (slug, title, summary, body, created_at, updated_at) VALUES (?,?,?,?,?,?) ON CONFLICT(slug) DO NOTHING').run(basename(f, '.md'), title, summary, body, t, t);
  console.log(r.changes ? 'added' : 'already there', basename(f));
}
