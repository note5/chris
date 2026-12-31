import test from 'node:test';
import assert from 'node:assert/strict';
import { site } from './helper.js';

test('a draft stays hidden until published, and unpublishing hides it again', async () => {
  const s = site(), cookie = await s.login();
  const all = async () => (await Promise.all(['/', '/blog', '/feed.xml', '/sitemap.xml', '/api/posts'].map(async p => (await s.call('GET', p)).text()))).map(t => t.includes('modbus-notes'));
  const p = await (await s.call('POST', '/api/admin/posts', { cookie, json: { title: 'Modbus notes', summary: 'S', body: '## Hi' } })).json();
  assert.equal(p.slug, 'modbus-notes');
  assert.deepEqual(await all(), Array(5).fill(false));
  assert.equal((await s.call('GET', '/blog/modbus-notes')).status, 404);
  assert.equal((await s.call('GET', '/api/posts/modbus-notes')).status, 404);
  const pub = await (await s.call('PUT', '/api/admin/posts/' + p.id, { cookie, json: { ...p, published: true } })).json();
  assert.deepEqual(await all(), Array(5).fill(true));
  const page = await (await s.call('GET', '/blog/modbus-notes')).text();
  assert.match(page, /<h2 id="hi">Hi<\/h2>/); assert.match(page, /"@type":"BlogPosting"/); assert.match(page, /rel="canonical" href="https:\/\/ccb-technologies.co.ke\/blog\/modbus-notes"/);
  const again = await (await s.call('PUT', '/api/admin/posts/' + p.id, { cookie, json: { ...p, title: 'New', published: true } })).json();
  assert.equal(again.published_at, pub.published_at);
  await s.call('PUT', '/api/admin/posts/' + p.id, { cookie, json: { ...p, published: false } });
  assert.deepEqual(await all(), Array(5).fill(false));
});

test('read more lines only show posts that are out, and long posts start with their contents', async () => {
  const s = site(), cookie = await s.login(), post = json => s.call('POST', '/api/admin/posts', { cookie, json }), html = async p => (await s.call('GET', p)).text();
  await post({ title: 'Out', slug: 'out', published: true }); await post({ title: 'Later', slug: 'later' });
  const parts = Array.from({ length: 8 }, (_, i) => `## Part ${i} & more`).join('\n\ntext\n\n');
  await post({ title: 'Main', slug: 'main', published: true, body: `${parts}\n\nRead more: [Out](/blog/out), [Later, soon](/blog/later), [Else](https://example.com)\n\nRead more: [Later](/blog/later)` });
  for (const page of [await html('/blog/main'), JSON.parse(await html('/api/posts/main')).html]) {
    assert.match(page, /<p class="more">Read more: <a href="\/blog\/out">Out<\/a>, <a href="https:\/\/example.com">Else<\/a><\/p>/);
    assert.ok(!page.includes('/blog/later')); assert.equal(page.match(/Read more/g).length, 1);
    assert.match(page, /<ul class="toc".*<a href="#part-3-more">Part 3 &amp; more<\/a>/); assert.match(page, /<h2 id="part-3-more">/);
  }
  assert.ok(!(await html('/blog/out')).includes('class="toc"'));
  s.db.prepare("UPDATE posts SET published_at = ? WHERE slug = 'later'").run(new Date(Date.now() - 1000).toISOString());
  assert.equal((await html('/blog/main')).match(/\/blog\/later/g).length, 2);
});

test('titles are escaped and two posts cannot share an address', async () => {
  const s = site(), cookie = await s.login(), title = '</title><script>x</script>';
  await s.call('POST', '/api/admin/posts', { cookie, json: { title, slug: 'a', published: true } });
  for (const p of ['/', '/blog', '/blog/a', '/feed.xml']) assert.ok(!(await (await s.call('GET', p)).text()).includes('<script>x'), p);
  assert.equal((await s.call('POST', '/api/admin/posts', { cookie, json: { title: 'b', slug: 'a' } })).status, 409);
});

test('the contact form has its own page', async () => {
  const s = site(), [home, contact] = await Promise.all(['/', '/contact'].map(async p => (await s.call('GET', p)).text()));
  assert.deepEqual([home, contact].map(t => t.includes('action="/contact"')), [false, true]);
  assert.ok(home.includes('href="/contact"'));
});

const send = (s, f) => s.call('POST', '/contact', { form: new URLSearchParams({ name: 'Ann', email: 'ann@example.com', subject: 'Hi', message: 'Hello', ...f }) });

test('contact messages are saved and emailed; bots, bad input and floods are not', async () => {
  const mails = [], s = site({ sendMail: async m => { mails.push(m); } });
  assert.equal((await send(s, {})).status, 303);
  assert.equal((await send(s, { website: 'spam' })).status, 303);
  assert.equal((await send(s, { email: 'nope' })).status, 400);
  for (let i = 0; i < 4; i++) await send(s, {});
  assert.equal((await send(s, {})).status, 429);
  const rows = s.db.prepare('SELECT * FROM messages').all();
  assert.deepEqual([rows.length, mails.length, !!rows[0].emailed_at], [5, 5, true]);
});

test('a failed email still keeps the message', async () => {
  const s = site({ sendMail: async () => { throw new Error('down'); } });
  assert.equal((await send(s, {})).status, 303);
  assert.equal(s.db.prepare('SELECT emailed_at FROM messages').get().emailed_at, null);
});

test('files outside the site folder are not served', async () => {
  const s = site();
  for (const p of ['/../app.js', '/%2e%2e/app.js', '/..%2fdb.js', '/images/..%2fsite.db', '/images/site.db', '/nothing']) assert.equal((await s.call('GET', p)).status, 404, p);
});

test('a scheduled post appears only when its time comes', async () => {
  const s = site(), cookie = await s.login(), later = new Date(Date.now() + 36e5).toISOString();
  const seen = async () => (await Promise.all(['/', '/blog', '/feed.xml', '/sitemap.xml', '/api/posts'].map(async p => (await s.call('GET', p)).text()))).map(t => t.includes('later-post'));
  const p = await (await s.call('POST', '/api/admin/posts', { cookie, json: { title: 'Later post', body: 'youtube:vkJLxh5Ul0A', published: true, publish_at: later } })).json();
  assert.equal(p.published_at, later);
  assert.deepEqual(await seen(), Array(5).fill(false));
  assert.equal((await s.call('GET', '/blog/later-post')).status, 404);
  assert.equal((await s.call('GET', '/api/posts/later-post')).status, 404);
  const same = await (await s.call('PUT', '/api/admin/posts/' + p.id, { cookie, json: { ...p, published: true } })).json();
  assert.equal(same.published_at, later); // editing keeps the time
  s.db.prepare('UPDATE posts SET published_at = ?').run(new Date(Date.now() - 1000).toISOString());
  assert.deepEqual(await seen(), Array(5).fill(true));
  const r = await s.call('GET', '/blog/later-post');
  assert.match(await r.text(), /youtube-nocookie\.com\/embed\/vkJLxh5Ul0A"/);
  assert.match(r.headers.get('content-security-policy'), /frame-src https:\/\/www\.youtube-nocookie\.com/);
});

test('a video that is not out yet shows its date and no player', async () => {
  const { markdown } = await import('../app/views.js');
  assert.match(markdown('a\n\nyoutube:vkJLxh5Ul0A 2099-01-02T20:00+03:00\n\nb'), /comes out on January 2, 2099/);
  assert.ok(!markdown('youtube:vkJLxh5Ul0A 2099-01-02T20:00+03:00').includes('iframe'));
  assert.match(markdown('youtube:vkJLxh5Ul0A 2020-01-02T20:00+03:00'), /iframe/);
});

test('pictures can sit anywhere in a post', async () => {
  const { markdown } = await import('../app/views.js');
  const a = '![one](/images/a.webp)', b = '![two](/images/b.webp "It\'s 5\\" <wide>")';
  assert.match(markdown(a), /^<figure class="pic"><img loading="lazy" src="\/images\/a.webp" alt="one"><\/figure>\s*$/);
  assert.match(markdown(b), /<figcaption class="cap">It's 5&#34; &#60;wide&#62;<\/figcaption>/);
  assert.match(markdown(`${a}\n${b}`), /^<div class="pics"><figure.*<\/figure><figure.*<\/figure><\/div>\s*$/);
  assert.match(markdown(`before ${a}{right small} **after**`), /^<p>before <span class="pic right small">.*<\/span> <strong>after<\/strong><\/p>\s*$/);
  assert.match(markdown(`before ${a} ${b} after`), /^<p>before <span class="pics"><span.*<\/span> after<\/p>\s*$/);
  assert.match(markdown(`press ${a}{inline} now`), /<p>press <img loading="lazy" class="inline"/);
  assert.ok(!markdown('![x](/images/a.webp){right onload=x}').includes('<span class="pic right'));
  assert.match(markdown('```\n' + a + '\n```'), /<pre><code>!\[one\]/);
});

test('the editor reads and writes back pictures', async () => {
  const { findPictures, writePicture } = await import('../app/pictures.js');
  const p = { alt: 'a [b] \\ c', url: '/images/a.webp', caption: 'say "hi"', look: ['left', 'small'] };
  const { from, to, ...back } = findPictures('x ' + writePicture(p) + ' y')[0];
  assert.deepEqual(back, p);
  assert.deepEqual(findPictures('`![c](/c)` ![a](/a)\n\n![b](/b)').map(x => x.url), ['/a', '/b']);
});

test('the old hosting page leads to the home page and clears the saved copy', async () => {
  const r = await site().call('GET', '/cgi-sys/defaultwebpage.cgi');
  assert.deepEqual([r.status, r.headers.get('location'), r.headers.get('clear-site-data')], [302, '/?home', '"cache"']);
});
