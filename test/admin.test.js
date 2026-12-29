import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { site } from './helper.js';

const PUBLIC = 'ccb-technologies.co.ke';

test('admin does not exist on the public host name', async () => {
  const s = site(), cookie = await s.login();
  for (const [m, p] of [['GET', '/admin'], ['GET', '/admin/'], ['GET', '/admin/index.html'], ['GET', '//admin/index.html'], ['GET', '/%61dmin/index.html'], ['GET', '/api/admin/posts'], ['POST', '/api/admin/login']])
    assert.equal((await s.call(m, p, { host: PUBLIC, cookie })).status, 404, `${m} ${p}`);
});

test('the API needs a session, and signing out ends it', async () => {
  const s = site();
  for (const [m, p] of [['GET', '/posts'], ['POST', '/posts'], ['PUT', '/posts/1'], ['DELETE', '/posts/1'], ['POST', '/images'], ['GET', '/messages'], ['POST', '/preview']])
    assert.equal((await s.call(m, '/api/admin' + p, { cookie: 'admin=made-up' })).status, 401, `${m} ${p}`);
  const cookie = await s.login();
  assert.equal((await s.call('GET', '/api/admin/posts', { cookie })).status, 200);
  await s.call('POST', '/api/admin/logout', { cookie });
  assert.equal((await s.call('GET', '/api/admin/posts', { cookie })).status, 401);
});

test('the session cookie is locked down and guessing is limited', async () => {
  const s = site();
  const r = await s.call('POST', '/api/admin/login', { json: { password: 'correct horse battery' } });
  for (const x of [/HttpOnly/i, /Secure/i, /SameSite=Strict/i]) assert.match(r.headers.get('set-cookie'), x);
  const codes = [];
  for (let i = 0; i < 6; i++) codes.push((await s.call('POST', '/api/admin/login', { json: { password: 'no' } })).status);
  assert.deepEqual(codes, [401, 401, 401, 401, 429, 429]);
});

test('requests from another site are refused', async () => {
  const s = site(), cookie = await s.login();
  assert.equal((await s.call('POST', '/api/admin/posts', { cookie, json: { title: 'x' }, origin: 'https://evil.example' })).status, 403);
});

test('images are re-encoded, and one in use cannot be deleted', async () => {
  const s = site(), cookie = await s.login();
  const up = (data, name) => { const form = new FormData(); form.append('file', new File([data], name)); return s.call('POST', '/api/admin/images', { cookie, form }); };
  const png = await sharp({ create: { width: 2000, height: 1000, channels: 3, background: '#8de6da' } }).png().toBuffer();
  const { id, url } = await (await up(png, 'board.png')).json();
  const got = await s.call('GET', url, { host: PUBLIC });
  const meta = await sharp(Buffer.from(await got.arrayBuffer())).metadata();
  assert.deepEqual([got.status, meta.format, meta.width], [200, 'webp', 1600]);
  assert.equal((await up('<script>alert(1)</script>', 'x.png')).status, 400);
  assert.equal((await s.call('POST', '/api/admin/posts', { cookie, json: { title: 'Heavy', body: '![x](data:image/png;base64,AAAA)' } })).status, 400);
  const frames = await sharp(Buffer.concat([Buffer.alloc(300, 0), Buffer.alloc(300, 255)]), { raw: { width: 10, height: 20, channels: 3, pageHeight: 10 } }).gif().toBuffer();
  const gif = await (await up(frames, 'move.gif')).json();
  assert.equal((await sharp(Buffer.from(await (await s.call('GET', gif.url)).arrayBuffer())).metadata()).pages, 2);
  assert.equal(s.db.prepare('SELECT height FROM images WHERE id = ?').get(gif.id).height, 10);
  const post = await (await s.call('POST', '/api/admin/posts', { cookie, json: { title: 'A', body: `![](${url})` } })).json();
  assert.equal((await s.call('DELETE', '/api/admin/images/' + id, { cookie })).status, 409);
  await s.call('DELETE', '/api/admin/posts/' + post.id, { cookie });
  assert.equal((await s.call('DELETE', '/api/admin/images/' + id, { cookie })).status, 200);
  assert.equal((await s.call('GET', url)).status, 404);
});

test('only the public pages can be framed by a local dashboard', async () => {
  const s = site(), csp = async p => (await s.call('GET', p)).headers.get('content-security-policy');
  assert.match(await csp('/'), /frame-ancestors 'self' http:\/\/127/);
  for (const p of ['/admin', '/api/admin/posts']) assert.match(await csp(p), /frame-ancestors 'self'$/);
});

test('the password from .env replaces the old one, and sessions survive when it is the same', async () => {
  const { usePassword, checkPassword } = await import('../app/db.js');
  const s = site(), cookie = await s.login(), status = async () => (await s.call('GET', '/api/admin/posts', { cookie })).status;
  assert.equal(usePassword(s.db, 'correct horse battery'), false);
  assert.equal(await status(), 200);
  assert.equal(usePassword(s.db, 'another long password'), true);
  assert.equal(await status(), 401);
  assert.deepEqual([checkPassword(s.db, 'another long password'), checkPassword(s.db, 'correct horse battery')], [true, false]);
  assert.throws(() => usePassword(s.db, 'short'));
});
