// Signing in to the editor, the same way as the trading monitor: username or email and password, then a 6-digit code
// by email; or a passkey alone, which already needs the device and its unlock. Through the tunnel on localhost
// the password is enough: the tunnel itself needs the server's SSH key.
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { setCookie } from 'hono/cookie';
import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse } from '@simplewebauthn/server';
import * as auth from './db.js';

const sha = s => createHash('sha256').update(s).digest();
const mask = e => e.replace(/^(.).*@/, '$1***@');

// Things that wait a short while in memory and are used once
function waiting(ms, max = 200) {
  const all = new Map();
  return {
    put(value) {
      for (const [k, v] of all) if (v.until < Date.now() || all.size >= max) all.delete(k);
      const id = randomBytes(18).toString('base64url');
      all.set(id, { value, until: Date.now() + ms });
      return id;
    },
    get: id => { const v = all.get(id); return v && v.until >= Date.now() ? v.value : null; },
    drop: id => all.delete(id),
    clear: () => all.clear(),
  };
}

export function signIn({ db, adminHost, hostOf, ip, limiter, sendCode, secureCookie }) {
  const open = new Hono(), mine = new Hono(); // before and after signing in
  const codes = waiting(10 * 6e4), resets = waiting(10 * 6e4), challenges = waiting(2 * 6e4);
  // Wrong tries are counted per visitor and in all; the tunnel is not held up by strangers' tries.
  const tries = limiter(5, 15 * 6e4), allTries = limiter(200, 36e5), sent = limiter(6, 36e5);
  const asked = limiter(4, 36e5), allResets = limiter(10, 36e5); // reset codes have their own limits, so a stranger asking for them cannot block signing in
  const blocked = c => !tries(ip(c), true) || (ip(c) !== 'local' && !allTries('all', true));
  const wrong = (c, error) => { tries(ip(c)); if (ip(c) !== 'local') allTries('all'); return c.json({ error }, 401); };
  const tooMany = c => c.json({ error: 'Too many tries. Wait 15 minutes.' }, 429);
  const done = c => {
    setCookie(c, 'admin', auth.newSession(db), { httpOnly: true, secure: secureCookie, sameSite: 'Strict', path: '/', maxAge: auth.SESSION_DAYS * 86400 });
    return c.json({ ok: true });
  };
  const site = c => hostOf(c) === adminHost ? { id: adminHost, origin: 'https://' + adminHost } : { id: 'localhost', origin: 'http://' + c.req.header('host') };
  const read = async c => (await c.req.json().catch(() => null)) ?? {};
  for (const p of ['/login', '/login/*', '/passkey/*']) open.use(p, bodyLimit({ maxSize: 16384 }));

  open.post('/login', async c => {
    if (blocked(c)) return tooMany(c);
    const { user, password } = await read(c);
    if (typeof user !== 'string' || typeof password !== 'string' || password.length > 500 || !auth.checkLogin(db, user, password)) return wrong(c, 'Wrong username or password');
    if (hostOf(c) !== adminHost) return done(c);
    const to = auth.loginEmail(db), code = String(randomInt(1e6)).padStart(6, '0');
    if (!sendCode || !to) return c.json({ error: 'Email is not set up, so no code can be sent. Use a passkey.' }, 503);
    if (!sent('all')) return c.json({ error: 'Too many codes sent. Wait an hour or use a passkey.' }, 429);
    try { await sendCode(to, code); } catch (e) { console.error('sign-in code not sent:', e.code ?? e.name); return c.json({ error: 'The code could not be sent. Try again or use a passkey.' }, 502); }
    codes.clear(); // a new sign-in replaces the waiting code
    return c.json({ pending: codes.put({ hash: sha(code), left: 5 }), to: mask(to) });
  });
  open.post('/login/code', async c => {
    if (blocked(c)) return tooMany(c);
    const { pending, code } = await read(c), wait = codes.get(pending);
    if (!wait) return c.json({ error: 'That code has expired. Sign in again.', expired: true }, 400);
    if (typeof code !== 'string' || !sha(code.trim()).equals(wait.hash)) { if (!--wait.left) codes.drop(pending); return wrong(c, 'Wrong code'); }
    codes.drop(pending);
    return done(c);
  });

  // A forgotten password: a code by email, then a new password. The answer is the same for a wrong name.
  open.post('/login/forgot', async c => {
    if (blocked(c)) return tooMany(c);
    const { user } = await read(c), to = auth.loginEmail(db), code = String(randomInt(1e6)).padStart(6, '0');
    if (!sendCode || !to) return c.json({ error: 'Email is not set up, so no code can be sent.' }, 503);
    if (!asked(ip(c))) return c.json({ error: 'Too many codes asked for. Wait an hour or use a passkey.' }, 429);
    const right = typeof user === 'string' && auth.isUser(db, user) && allResets('all');
    if (right) Promise.resolve(sendCode(to, code, 'reset')).catch(e => console.error('reset code not sent:', e.code ?? e.name));
    return c.json({ pending: resets.put({ hash: right ? sha(code) : randomBytes(32), left: 5 }) });
  });
  open.post('/login/reset', async c => {
    if (blocked(c)) return tooMany(c);
    const { pending, code, password } = await read(c), wait = resets.get(pending);
    if (!wait) return c.json({ error: 'That code has expired. Ask for a new one.', expired: true }, 400);
    if (typeof password !== 'string' || password.length < auth.SHORTEST) return c.json({ error: `A password needs at least ${auth.SHORTEST} characters.` }, 400); // does not use up a try
    if (typeof code !== 'string' || !sha(code.trim()).equals(wait.hash)) { if (!--wait.left) resets.drop(pending); return wrong(c, 'Wrong code'); }
    return change(c, password);
  });
  const change = (c, password) => {
    try { auth.setPassword(db, password); } catch (e) { return c.json({ error: e.message }, 400); }
    codes.clear(); resets.clear();
    return done(c); // this browser stays signed in, the others are signed out
  };
  mine.post('/password', bodyLimit({ maxSize: 16384 }), async c => {
    if (blocked(c)) return tooMany(c);
    const { current, password } = await read(c);
    if (!auth.checkPassword(db, current)) { wrong(c); return c.json({ error: 'The current password is wrong.' }, 403); }
    return change(c, password);
  });

  open.post('/passkey/options', async c => {
    const options = await generateAuthenticationOptions({ rpID: site(c).id, userVerification: 'required' });
    return c.json({ id: challenges.put({ challenge: options.challenge, use: 'login' }), options });
  });
  const take = (id, use) => { const w = challenges.get(id); challenges.drop(id); return w?.use === use ? w.challenge : null; };
  open.post('/passkey/login', async c => {
    if (blocked(c)) return tooMany(c);
    const { id, response } = await read(c), expectedChallenge = take(id, 'login'), at = site(c);
    if (!expectedChallenge) return c.json({ error: 'Took too long. Try again.' }, 400);
    const key = typeof response?.id === 'string' && db.prepare('SELECT * FROM passkeys WHERE id = ?').get(response.id);
    if (!key) return wrong(c, 'This passkey is not known here.');
    const r = await verifyAuthenticationResponse({ response, expectedChallenge, expectedOrigin: at.origin, expectedRPID: at.id, requireUserVerification: true,
      credential: { id: key.id, publicKey: new Uint8Array(key.public_key), counter: key.counter } }).catch(() => null);
    if (!r?.verified) return wrong(c, 'The passkey was not accepted.');
    db.prepare('UPDATE passkeys SET counter = ?, used_at = ? WHERE id = ?').run(r.authenticationInfo.newCounter, new Date().toISOString(), key.id);
    return done(c);
  });

  const list = () => db.prepare('SELECT id, name, created_at, used_at FROM passkeys ORDER BY created_at').all();
  mine.get('/passkeys', c => c.json(list()));
  mine.post('/passkeys/options', async c => {
    const options = await generateRegistrationOptions({ rpName: 'Christopher Bartonjo', rpID: site(c).id, userName: 'editor', userDisplayName: 'Site editor', userID: new Uint8Array(sha('editor')), attestationType: 'none',
      supportedAlgorithmIDs: [-7, -257], // ES256 and RS256, which every device and password manager knows. The library's own list starts with newer ones.
      excludeCredentials: list().map(({ id }) => ({ id })), authenticatorSelection: { residentKey: 'required', userVerification: 'required' } });
    return c.json({ id: challenges.put({ challenge: options.challenge, use: 'add' }), options });
  });
  mine.post('/passkeys', bodyLimit({ maxSize: 65536 }), async c => {
    const { id, response, name } = await read(c), expectedChallenge = take(id, 'add'), at = site(c);
    if (!expectedChallenge) return c.json({ error: 'Took too long. Try again.' }, 400);
    const r = await verifyRegistrationResponse({ response, expectedChallenge, expectedOrigin: at.origin, expectedRPID: at.id, requireUserVerification: true }).catch(() => null);
    if (!r?.verified) return c.json({ error: 'The passkey was not accepted.' }, 400);
    const { credential } = r.registrationInfo;
    db.prepare('INSERT INTO passkeys VALUES (?, ?, ?, ?, ?, NULL)').run(credential.id, credential.publicKey, credential.counter, String(name ?? '').trim().slice(0, 60) || 'Passkey', new Date().toISOString());
    return c.json(list());
  });
  mine.delete('/passkeys/:id', c => { db.prepare('DELETE FROM passkeys WHERE id = ?').run(c.req.param('id')); return c.json(list()); });
  return { open, mine };
}
