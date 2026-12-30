import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { site } from './helper.js';

const PUBLIC = 'ccb-technologies.co.ke';

test('admin does not exist on other host names', async () => {
  const s = site(), cookie = await s.login();
  for (const [m, p] of [['GET', '/admin'], ['GET', '/admin/'], ['GET', '/admin/index.html'], ['GET', '//admin/index.html'], ['GET', '/%61dmin/index.html'], ['GET', '/api/admin/posts'], ['POST', '/api/admin/login'], ['POST', '/api/admin/passkey/options']])
    assert.equal((await s.call(m, p, { host: 'other.example', cookie })).status, 404, `${m} ${p}`);
});

test('every address of the editor opens the editor, but a missing file is a 404', async () => {
  const s = site(), at = async p => { const r = await s.call('GET', p); return [r.status, /<div id="app">/.test(await r.text())]; };
  for (const p of ['/admin', '/admin/', '/admin/posts/12?view=preview', '/admin/images?unused=1', '/admin/messages']) assert.deepEqual(await at(p), [200, true], p);
  assert.equal((await at('/admin/assets/gone.js'))[0], 404);
  assert.equal((await s.call('GET', '/admin/posts', { host: 'other.example' })).status, 404);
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
  const r = await s.call('POST', '/api/admin/login', { json: { user: 'Chris', password: 'correct horse battery' } });
  for (const x of [/HttpOnly/i, /Secure/i, /SameSite=Strict/i]) assert.match(r.headers.get('set-cookie'), x);
  const codes = [];
  for (let i = 0; i < 6; i++) codes.push((await s.call('POST', '/api/admin/login', { json: { user: 'chris', password: 'no' } })).status);
  assert.deepEqual(codes, [401, 401, 401, 401, 401, 429]);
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

test('only the public pages can be framed, by the statistics dashboard', async () => {
  const s = site(), csp = async p => (await s.call('GET', p)).headers.get('content-security-policy');
  assert.match(await csp('/'), /frame-ancestors 'self' https:\/\/stats\.ccb-technologies\.co\.ke http:\/\/127/);
  for (const p of ['/admin', '/api/admin/posts']) assert.match(await csp(p), /frame-ancestors 'self'$/);
});

test('the sign-in from .env replaces the old one, and sessions survive when it is the same', async () => {
  const { useLogin, checkLogin } = await import('../app/db.js');
  const s = site(), cookie = await s.login(), status = async () => (await s.call('GET', '/api/admin/posts', { cookie })).status;
  assert.equal(useLogin(s.db, 'chris', 'correct horse battery'), false);
  assert.equal(await status(), 200);
  assert.equal(useLogin(s.db, 'chris', 'another long password'), true);
  assert.equal(await status(), 401);
  assert.deepEqual([['chris', 'another long password'], ['chris', 'correct horse battery'], ['admin', 'another long password'], ['', '']].map(x => checkLogin(s.db, ...x)), [true, false, false, false]);
  assert.throws(() => useLogin(s.db, 'chris', 'short'));
});

test('on the public address the password alone is not enough: a code goes to the email address', async () => {
  const mails = [], s = site({ sendCode: async (to, code) => { mails.push([to, code]); } }), json = { user: 'me@example.com', password: 'correct horse battery' };
  const post = (p, json) => s.call('POST', '/api/admin' + p, { host: PUBLIC, json, 'cf-connecting-ip': '203.0.113.9' });
  assert.equal((await post('/login', { ...json, password: 'x' })).status, 401);
  assert.equal(mails.length, 0);
  let r = await post('/login', json);
  assert.equal(r.headers.get('set-cookie'), null);
  const first = await r.json();
  assert.deepEqual([mails[0][0], /^\d{6}$/.test(mails[0][1]), first.to, JSON.stringify(first).includes(mails[0][1])], ['me@example.com', true, 'm***@example.com', false]);
  const { pending } = await (await post('/login', json)).json();
  assert.equal((await post('/login/code', { pending: first.pending, code: mails[0][1] })).status, 400); // replaced by the newer one
  assert.equal((await post('/login/code', { pending, code: mails[1][1] === '000000' ? '1' : '000000' })).status, 401);
  r = await post('/login/code', { pending, code: mails[1][1] });
  const cookie = r.headers.get('set-cookie').split(';')[0];
  assert.equal((await s.call('GET', '/api/admin/posts', { host: PUBLIC, cookie })).status, 200);
  assert.equal((await post('/login/code', { pending, code: mails[1][1] })).status, 400); // works once
  for (let i = 0; i < 3; i++) await post('/login/code', { pending: (await (await post('/login', json)).json()).pending, code: 'x' });
  assert.equal((await post('/login', json)).status, 429);
  const down = site({ sendCode: async () => { throw new Error('down'); } });
  assert.equal((await down.call('POST', '/api/admin/login', { host: PUBLIC, json })).status, 502);
  assert.equal((await site().call('POST', '/api/admin/login', { host: PUBLIC, json })).status, 503);
});

test('passkeys can only be added after signing in, and made-up ones are refused', async () => {
  const s = site(), go = (p, o) => s.call('POST', '/api/admin' + p, { host: PUBLIC, json: {}, ...o });
  assert.equal((await go('/passkeys/options')).status, 401);
  const { id, options } = await (await go('/passkey/options')).json();
  assert.deepEqual([options.rpId, options.userVerification], [PUBLIC, 'required']);
  assert.equal((await go('/passkey/login', { json: { id, response: { id: 'x' } } })).status, 401);
  assert.equal((await go('/passkey/login', { json: { id, response: { id: 'x' } } })).status, 400); // a challenge works once
});

test('a new passkey asks for signatures every device knows, and has a display name', async () => {
  const s = site(), cookie = await s.login(), { options } = await (await s.call('POST', '/api/admin/passkeys/options', { cookie, json: {} })).json();
  assert.deepEqual(options.pubKeyCredParams.map(p => p.alg), [-7, -257]);
  assert.ok(options.user.displayName);
});

test('a big picture can still be uploaded', async () => {
  const s = site(), cookie = await s.login(), form = new FormData();
  const data = await sharp({ create: { width: 700, height: 700, channels: 3, background: '#888', noise: { type: 'gaussian', mean: 128, sigma: 60 } } }).png().toBuffer();
  form.append('file', new File([data], 'big.png'));
  assert.ok(data.length > 100000);
  assert.equal((await s.call('POST', '/api/admin/images', { cookie, form })).status, 200);
});

test('the content list takes the blog state from the post and keeps the rest', async () => {
  const { mergeTopic } = await import('../app/tracker.js');
  const s = site(), cookie = await s.login(), call = async (m, p, json) => { const r = await s.call(m, '/api/admin' + p, { cookie, json }); return [r.status, await r.json()]; };
  const list = async () => (await call('GET', '/topics'))[1].topics;
  assert.equal((await s.call('GET', '/api/admin/topics')).status, 401);
  const [, post] = await call('POST', '/posts', { title: 'RS485' });
  assert.deepEqual((await list()).map(t => [t.id, t.name, t.pieces.blog.status]), [[null, 'RS485', 'draft']]); // shows up by itself
  mergeTopic(s.db, { topic: 'RS485 in one chip', area: 'Circuits', post: 'rs485', blog: { status: 'review' }, short: { status: 'scheduled', at: '2020-01-02T20:00+03:00', url: 'javascript:alert(1)' } });
  let [t, ...others] = await list();
  assert.deepEqual([others.length, t.pieces.blog.status, t.pieces.short.at, t.pieces.short.late, t.pieces.short.url], [0, 'review', '2020-01-02T17:00:00.000Z', true, '']);
  await call('PUT', '/posts/' + post.id, { title: 'RS485', published: true });
  mergeTopic(s.db, { topic: 'RS485 in one chip', short: { status: 'live', url: 'https://youtu.be/x' } });
  [t] = await list();
  assert.deepEqual([t.area, t.pieces.blog.status, t.pieces.blog.url, t.pieces.short.status, t.pieces.short.at, t.pieces.short.late], ['Circuits', 'live', '/blog/rs485', 'live', '2020-01-02T17:00:00.000Z', false]);
  assert.equal((await call('PUT', '/topics/' + t.id, { ...t, name: 'RS485', pieces: { ...t.pieces, short: { status: '' } } }))[0], 200);
  assert.deepEqual(Object.keys((await list())[0].pieces), ['blog']);
  assert.equal((await call('POST', '/topics', { name: 'RS485' }))[0], 400);
  assert.equal((await call('PUT', '/topics/99', { name: 'Nothing' }))[0], 404);
  assert.throws(() => mergeTopic(s.db, { topic: 'X', video: { status: 'live' } }), /cannot use video/);
  assert.throws(() => mergeTopic(s.db, { topic: 'X', short: { status: 'done' } }), /cannot use short/);
  assert.equal((await call('DELETE', '/topics/' + t.id))[0], 200);
  assert.deepEqual((await list()).map(t => [t.id, t.pieces.blog.status]), [[null, 'live']]);
});

test('the password can be changed in the editor, and a deploy with the same .env keeps it', async () => {
  const { useLogin, checkLogin } = await import('../app/db.js');
  const s = site(), other = await s.login(), cookie = await s.login(), old = 'correct horse battery', fresh = 'a brand new password';
  const go = (json, cookie) => s.call('POST', '/api/admin/password', { cookie, json }), status = async cookie => (await s.call('GET', '/api/admin/posts', { cookie })).status;
  assert.equal((await go({ current: old, password: fresh })).status, 401);
  assert.equal((await go({ current: 'nope', password: fresh }, cookie)).status, 403);
  assert.equal((await go({ current: old, password: 'short' }, cookie)).status, 400);
  assert.equal(await status(other), 200); // nothing changed yet
  const r = await go({ current: old, password: fresh }, cookie);
  assert.equal(r.status, 200);
  assert.deepEqual([await status(other), await status(cookie), await status(r.headers.get('set-cookie').split(';')[0])], [401, 401, 200]);
  assert.equal(useLogin(s.db, 'chris', old, 'me@example.com'), false);
  assert.deepEqual([checkLogin(s.db, 'chris', fresh), checkLogin(s.db, 'chris', old)], [true, false]);
  assert.equal(useLogin(s.db, 'chris', 'changed in the file', 'me@example.com'), true); // an edited .env wins
  assert.equal(checkLogin(s.db, 'chris', 'changed in the file'), true);
});

test('a forgotten password is reset with a code by email, and a wrong name gets the same answer but no email', async () => {
  const { checkLogin } = await import('../app/db.js');
  const mails = [], s = site({ sendCode: async (...m) => { mails.push(m); } }), fresh = 'a brand new password', cookie = await s.login();
  const post = (p, json, visitor = '203.0.113.9') => s.call('POST', '/api/admin' + p, { host: PUBLIC, json, 'cf-connecting-ip': visitor });
  const wrong = await post('/login/forgot', { user: 'admin' }), right = await post('/login/forgot', { user: 'Chris' });
  const [a, b] = [await wrong.json(), await right.json()];
  assert.deepEqual([wrong.status, right.status, Object.keys(a), Object.keys(b), mails.length, mails[0][0], mails[0][2]], [200, 200, ['pending'], ['pending'], 1, 'me@example.com', 'reset']);
  const code = mails[0][1];
  assert.equal((await post('/login/code', { pending: b.pending, code })).status, 400); // a reset code does not sign in
  assert.equal((await post('/login/reset', { pending: a.pending, code, password: fresh })).status, 401);
  assert.equal((await post('/login/reset', { pending: b.pending, code, password: 'short' })).status, 400);
  assert.equal((await post('/login/reset', { pending: b.pending, code: code === '000000' ? '1' : '000000', password: fresh })).status, 401);
  assert.equal(checkLogin(s.db, 'chris', 'correct horse battery'), true);
  const r = await post('/login/reset', { pending: b.pending, code, password: fresh });
  assert.deepEqual([r.status, checkLogin(s.db, 'chris', fresh), (await s.call('GET', '/api/admin/posts', { cookie })).status], [200, true, 401]);
  assert.equal((await s.call('GET', '/api/admin/posts', { host: PUBLIC, cookie: r.headers.get('set-cookie').split(';')[0] })).status, 200);
  assert.equal((await post('/login/reset', { pending: b.pending, code, password: fresh + '2' })).status, 400); // works once
  for (let i = 0; i < 4; i++) await post('/login/forgot', { user: 'chris' }, '203.0.113.10');
  assert.equal((await post('/login/forgot', { user: 'chris' }, '203.0.113.10')).status, 429);
  assert.equal((await post('/login', { user: 'chris', password: fresh }, '203.0.113.11')).status, 200); // signing in still works
  assert.equal((await site().call('POST', '/api/admin/login/forgot', { json: { user: 'chris' } })).status, 503);
});
