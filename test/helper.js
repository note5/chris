import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb, useLogin } from '../app/db.js';
import { createApp } from '../app/app.js';

export function site(opts = {}) {
  const dataDir = mkdtempSync(join(tmpdir(), 'site-')), db = openDb(join(dataDir, 'site.db'));
  useLogin(db, 'chris', 'correct horse battery', 'me@example.com');
  const app = createApp({ db, dataDir, adminHost: 'ccb-technologies.co.ke', ...opts });
  const call = (method, path, { host = 'localhost', json, form, cookie, ...headers } = {}) => app.request(`http://${host}${path}`, {
    method, body: json ? JSON.stringify(json) : form, headers: { host, ...(json && { 'content-type': 'application/json' }), ...(cookie && { cookie }), ...headers } });
  const login = async () => (await call('POST', '/api/admin/login', { json: { user: 'chris', password: 'correct horse battery' } })).headers.get('set-cookie').split(';')[0];
  return { db, call, login };
}
