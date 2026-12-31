import { mkdirSync, rmSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { getCookie, deleteCookie } from 'hono/cookie';
import { serveStatic } from '@hono/node-server/serve-static';
import sharp from 'sharp';
import * as auth from './db.js';
import * as view from './views.js';
import { signIn } from './signin.js';
import { hasImageData } from './pictures.js';
import { KINDS, STATES, saveTopic, topics } from './tracker.js';

const now = () => new Date().toISOString();
const slugify = s => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);
const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

// At most `max` hits per key in `ms`.
function limiter(max, ms) {
  const hits = new Map();
  return (key, onlyLook = false) => {
    const t = Date.now();
    if (hits.size > 5000) hits.clear();
    const list = (hits.get(key) ?? []).filter(x => t - x < ms);
    if (list.length >= max) return false;
    if (!onlyLook) hits.set(key, [...list, t]);
    return true;
  };
}

export function createApp({ db, dataDir, adminHost = null, secureCookie = true, sendMail = null, sendCode = null }) {
  const images = join(dataDir, 'images');
  mkdirSync(images, { recursive: true });
  const app = new Hono();
  const hostOf = c => (c.req.header('host') ?? '').replace(/:\d+$/, '').toLowerCase();
  const ip = c => c.req.header('cf-connecting-ip') ?? 'local';
  const size = id => db.prepare('SELECT width, height FROM images WHERE id = ?').get(id);
  const published = (extra = '') => db.prepare(`SELECT * FROM posts WHERE published_at <= ? ORDER BY published_at DESC, id DESC ${extra}`).all(now()); // a later date is a scheduled post
  const bySlug = slug => db.prepare('SELECT * FROM posts WHERE slug = ? AND published_at <= ?').get(slug, now());
  const isOut = slug => !!bySlug(slug);

  app.use(async (c, next) => {
    await next();
    // Umami's heatmaps show the page in a frame; its dashboard is on stats.ccb-technologies.co.ke, or on localhost through a tunnel.
    const frames = /admin/i.test(c.req.path) ? "'self'" : "'self' https://stats.ccb-technologies.co.ke http://127.0.0.1:* http://localhost:*";
    c.header('Content-Security-Policy', "default-src 'self'; img-src 'self' data: https:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; frame-src https://www.youtube-nocookie.com; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors " + frames);
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
    if (!c.res.headers.has('Cache-Control')) c.header('Cache-Control', 'no-cache');
  });

  // ----- public pages -----
  app.get('/', c => c.html(view.home(published('LIMIT 3'), size)));
  app.get('/blog', c => c.html(view.blog(published())));
  app.get('/blog/', c => c.redirect('/blog', 301));
  app.get('/blog/:slug', c => {
    const post = bySlug(c.req.param('slug'));
    return post ? c.html(view.post(post, size, isOut)) : c.notFound();
  });
  app.get('/feed.xml', c => c.body(view.feed(published('LIMIT 20')), 200, { 'Content-Type': 'application/rss+xml; charset=utf-8' }));
  app.get('/sitemap.xml', c => c.body(view.sitemap(published()), 200, { 'Content-Type': 'application/xml; charset=utf-8' }));

  const perVisitor = limiter(5, 36e5), perDay = limiter(200, 864e5);
  app.get('/contact', c => c.html(view.contact()));
  app.post('/contact', bodyLimit({ maxSize: 64 * 1024 }), async c => {
    const f = await c.req.parseBody();
    if (f.website) return c.redirect('/thanks', 303); // hidden field: only bots fill it
    const m = { name: text(f.name, 120), email: text(f.email, 200), subject: text(f.subject, 200), body: text(f.message, 10000) };
    if (!m.name || !m.body || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m.email))
      return c.html(view.notice('Something is missing', 'Please go back and fill in your name, a valid email address and a message.'), 400);
    if (!perVisitor(ip(c)) || !perDay('all'))
      return c.html(view.notice('Too many messages', 'Please try again later, or send me an email instead.'), 429);
    const { lastInsertRowid: id } = db.prepare('INSERT INTO messages (name, email, subject, body, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(m.name, m.email, m.subject, m.body, now());
    if (sendMail) sendMail(m).then(
      () => db.prepare('UPDATE messages SET emailed_at = ? WHERE id = ?').run(now(), id),
      e => console.error('email not sent:', e.message));
    return c.redirect('/thanks', 303);
  });
  app.get('/thanks', c => c.html(view.notice('Message sent', 'Thank you. I will get back to you by email.')));

  // ----- public API -----
  const brief = ({ slug, title, summary, cover, published_at }) => ({ slug, title, summary, cover, published_at });
  app.get('/api/posts', c => c.json(published().map(brief)));
  app.get('/api/posts/:slug', c => {
    const p = bySlug(c.req.param('slug'));
    return p ? c.json({ ...brief(p), html: view.article(p, size, isOut) }) : c.json({ error: 'Not found' }, 404);
  });

  // ----- admin: only on the allowed host names, everything else sees a 404 -----
  const adminOnly = async (c, next) => {
    const host = hostOf(c);
    if (![adminHost, 'localhost', '127.0.0.1'].includes(host)) return c.notFound();
    c.header('X-Robots-Tag', 'noindex');
    const origin = c.req.header('origin');
    if (c.req.method !== 'GET' && origin && new URL(origin).host !== c.req.header('host')) return c.json({ error: 'Wrong origin' }, 403);
    c.header('Cache-Control', 'no-store');
    await next();
  };
  app.use('/admin', adminOnly);
  app.use('/admin/*', adminOnly);
  app.use('/api/admin/*', adminOnly);

  const { open, mine } = signIn({ db, adminHost, hostOf, ip, limiter, sendCode, secureCookie });
  app.route('/api/admin', open);

  const admin = new Hono();
  admin.use(async (c, next) => auth.validSession(db, getCookie(c, 'admin')) ? next() : c.json({ error: 'Sign in' }, 401));
  admin.route('/', mine);
  admin.post('/logout', c => { auth.endSession(db, getCookie(c, 'admin')); deleteCookie(c, 'admin', { path: '/' }); return c.json({ ok: true }); });
  admin.get('/status', c => c.json({ email: !!sendMail, unread: db.prepare('SELECT count(*) n FROM messages WHERE read_at IS NULL').get().n }));

  admin.get('/posts', c => c.json(db.prepare('SELECT * FROM posts ORDER BY published_at IS NOT NULL, coalesce(published_at, updated_at) DESC').all()));
  const readPost = async c => {
    const b = await c.req.json().catch(() => ({}));
    const title = text(b.title, 200);
    return { title, slug: slugify(text(b.slug, 200) || title), summary: text(b.summary, 400), body: typeof b.body === 'string' ? b.body.slice(0, 500000) : '',
      cover: /^\/images\/[\w-]+\.webp$/.test(b.cover ?? '') ? b.cover : null, published: !!b.published,
      at: Number.isNaN(Date.parse(b.publish_at ?? '')) ? null : new Date(b.publish_at).toISOString() };
  };
  const save = (c, p, id) => {
    if (hasImageData(p.body)) return c.json({ error: 'A picture is pasted into the text itself. Upload it so the post only holds a link.' }, 400);
    if (!p.title || !p.slug) return c.json({ error: 'A post needs a title.' }, 400);
    if (db.prepare('SELECT 1 FROM posts WHERE slug = ? AND id <> ?').get(p.slug, id ?? 0)) return c.json({ error: 'Another post already uses that address.' }, 409);
    const t = now(), old = id && db.prepare('SELECT * FROM posts WHERE id = ?').get(id);
    if (id && !old) return c.json({ error: 'Not found' }, 404);
    const at = p.published ? (p.at ?? old?.published_at ?? t) : null; // the first publish sets the date, unless one was chosen
    if (old) db.prepare('UPDATE posts SET slug=?, title=?, summary=?, body=?, cover=?, published_at=?, updated_at=? WHERE id=?').run(p.slug, p.title, p.summary, p.body, p.cover, at, t, id);
    else id = db.prepare('INSERT INTO posts (slug, title, summary, body, cover, published_at, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)').run(p.slug, p.title, p.summary, p.body, p.cover, at, t, t).lastInsertRowid;
    return c.json(db.prepare('SELECT * FROM posts WHERE id = ?').get(id));
  };
  admin.post('/posts', bodyLimit({ maxSize: 1e6 }), async c => save(c, await readPost(c)));
  admin.put('/posts/:id', bodyLimit({ maxSize: 1e6 }), async c => save(c, await readPost(c), Number(c.req.param('id'))));
  admin.delete('/posts/:id', c => { db.prepare('DELETE FROM posts WHERE id = ?').run(Number(c.req.param('id'))); return c.json({ ok: true }); });
  admin.post('/preview', bodyLimit({ maxSize: 1e6 }), async c => c.json({ html: view.markdown((await c.req.json()).body ?? '') }));

  admin.get('/topics', c => c.json({ kinds: KINDS, states: STATES, topics: topics(db) }));
  const keep = async c => {
    try {
      const id = saveTopic(db, await c.req.json(), Number(c.req.param('id')) || null);
      return id ? c.json({ id }) : c.json({ error: 'Not found' }, 404);
    } catch (e) { return c.json({ error: e.message }, 400); }
  };
  admin.post('/topics', bodyLimit({ maxSize: 5e4 }), keep);
  admin.put('/topics/:id', bodyLimit({ maxSize: 5e4 }), keep);
  admin.delete('/topics/:id', c => { db.prepare('DELETE FROM topics WHERE id = ?').run(Number(c.req.param('id'))); return c.json({ ok: true }); });

  const usedIn = url => db.prepare('SELECT title FROM posts WHERE cover = ? OR instr(body, ?) ORDER BY id').all(url, url);
  admin.get('/images', c => c.json(db.prepare('SELECT * FROM images ORDER BY created_at DESC').all().map(i => {
    const url = `/images/${i.id}.webp`;
    return { ...i, url, used: usedIn(url).map(p => p.title) };
  })));
  admin.post('/images', bodyLimit({ maxSize: 15e6, onError: c => c.json({ error: 'Images can be up to 15 MB.' }, 413) }), async c => {
    const { file } = await c.req.parseBody();
    if (!(file instanceof File)) return c.json({ error: 'No image' }, 400);
    const id = randomBytes(8).toString('hex');
    try { // re-encoding also removes location and camera details from phone photos
      const data = Buffer.from(await file.arrayBuffer()), moving = ((await sharp(data).metadata()).pages ?? 1) > 1; // GIFs stay animated
      const input = sharp(data, { limitInputPixels: 6e7, animated: moving });
      const r = await (moving ? input : input.rotate()).resize({ width: 1600, withoutEnlargement: true }).webp({ quality: 82 }).toFile(join(images, id + '.webp'));
      db.prepare('INSERT INTO images VALUES (?, ?, ?, ?, ?, ?)').run(id, text(file.name, 200) || 'image', r.width, r.pageHeight ?? r.height, r.size, now());
    } catch { return c.json({ error: 'That file is not an image I can read.' }, 400); }
    return c.json({ id, url: `/images/${id}.webp` });
  });
  admin.delete('/images/:id', c => {
    const id = c.req.param('id'), url = `/images/${id}.webp`;
    if (!db.prepare('SELECT 1 FROM images WHERE id = ?').get(id)) return c.json({ error: 'Not found' }, 404);
    const [used] = usedIn(url);
    if (used) return c.json({ error: `Used in "${used.title}".` }, 409);
    rmSync(join(images, id + '.webp'), { force: true });
    db.prepare('DELETE FROM images WHERE id = ?').run(id);
    return c.json({ ok: true });
  });

  admin.get('/messages', c => c.json(db.prepare('SELECT * FROM messages ORDER BY id DESC LIMIT 500').all()));
  admin.post('/messages/:id/read', c => { db.prepare('UPDATE messages SET read_at = coalesce(read_at, ?) WHERE id = ?').run(now(), Number(c.req.param('id'))); return c.json({ ok: true }); });
  admin.delete('/messages/:id', c => { db.prepare('DELETE FROM messages WHERE id = ?').run(Number(c.req.param('id'))); return c.json({ ok: true }); });
  app.route('/api/admin', admin);

  // ----- files -----
  const root = import.meta.dirname;
  const long = (_, c) => { c.header('Cache-Control', 'public, max-age=31536000, immutable'); };
  // The old hosting's front page sent browsers here, and some still have it saved: drop their saved copy.
  // The "?" part makes sure the saved front page is not used again.
  app.get('/cgi-sys/defaultwebpage.cgi', c => { c.header('Clear-Site-Data', '"cache"'); c.header('Cache-Control', 'no-store'); return c.redirect('/?home', 302); });
  app.get('/images/:file{[\\w-]+\\.webp}', serveStatic({ root: dataDir, onFound: long }));
  app.get('/admin', serveStatic({ root: join(root, 'static'), path: 'admin/index.html' }));
  app.get('/admin/*', serveStatic({ root: join(root, 'static') }));
  app.get('/admin/*', (c, next) => c.req.path.startsWith('/admin/assets/') ? c.notFound() : next(), serveStatic({ root: join(root, 'static'), path: 'admin/index.html' })); // the editor's own addresses, like /admin/posts/12
  app.get('/fonts/*', serveStatic({ root: join(root, 'static'), onFound: long }));
  app.get('/ChristopherBartonjoResume.pdf', serveStatic({ root: join(root, 'static'), onFound: (_, c) => { c.header('Cache-Control', 'no-cache'); } })); // a new CV shows right away
  app.get('/*', serveStatic({ root: join(root, 'static') }));

  app.notFound(c => c.req.path.startsWith('/api/') ? c.json({ error: 'Not found' }, 404)
    : c.html(view.notice('Page not found', 'There is nothing at this address.'), 404));
  app.onError((e, c) => { console.error(e); return c.text('Something went wrong.', 500); });
  return app;
}
