// The content list: one topic per row, with the state of its blog post, videos and social posts.
export const KINDS = { blog: 'Blog', short: 'Short', long: 'Long video', linkedin: 'LinkedIn', tiktok: 'TikTok', x: 'X' };
export const STATES = { idea: 'Idea', written: 'Written', draft: 'Draft', review: 'Needs your OK', scheduled: 'Scheduled', live: 'Live', private: 'Private' };

const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const piece = p => Object.hasOwn(STATES, p?.status ?? '') ? {
  status: p.status, at: Number.isNaN(Date.parse(p.at ?? '')) ? null : new Date(p.at).toISOString(),
  url: /^https?:\/\//.test(p.url ?? '') ? text(p.url, 500) : '', note: text(p.note, 300) } : null;
const clean = all => Object.fromEntries(Object.keys(KINDS).map(k => [k, piece(all?.[k])]).filter(([, p]) => p));

// The state of a blog post comes from the post itself. Only "needs your OK", a planned date and a note are kept here, for a draft.
function blog(post, kept, now) {
  if (post.published_at) return { status: post.published_at > now ? 'scheduled' : 'live', at: post.published_at, url: `/blog/${post.slug}`, note: kept?.note ?? '' };
  return { status: kept?.status === 'review' ? 'review' : 'draft', at: kept?.at ?? null, url: `/admin/posts/${post.id}`, note: kept?.note ?? '' };
}

export function topics(db) {
  const now = new Date().toISOString(), posts = db.prepare('SELECT id, slug, title, published_at FROM posts ORDER BY id').all();
  const rows = db.prepare('SELECT * FROM topics ORDER BY id').all().map(t => ({ ...t, pieces: JSON.parse(t.pieces) }));
  for (const p of posts) if (!rows.some(t => t.post_id === p.id)) rows.push({ id: null, name: p.title, area: '', post_id: p.id, pieces: {} }); // a new post shows up by itself
  for (const t of rows) {
    const post = posts.find(p => p.id === t.post_id);
    if (post) t.pieces.blog = blog(post, t.pieces.blog, now);
    t.pieces = Object.fromEntries(Object.keys(KINDS).filter(k => t.pieces[k]).map(k => [k, t.pieces[k]]));
    for (const [k, p] of Object.entries(t.pieces)) p.late = k !== 'blog' && p.status === 'scheduled' && !!p.at && p.at < now; // nobody has confirmed that it went out
  }
  return rows;
}

export function saveTopic(db, b, id = null) {
  const name = text(b.name, 200), post = db.prepare('SELECT id FROM posts WHERE id = ?').get(Number(b.post_id) || 0)?.id ?? null;
  if (!name) throw new Error('A topic needs a name.');
  if (db.prepare('SELECT 1 FROM topics WHERE (name = ? OR post_id = ?) AND id <> ?').get(name, post, id ?? 0)) throw new Error('Another topic already has that name or blog post.');
  const values = [name, text(b.area, 60), post, JSON.stringify(clean(b.pieces))];
  if (id) return db.prepare('UPDATE topics SET name = ?, area = ?, post_id = ?, pieces = ? WHERE id = ?').run(...values, id).changes ? id : null;
  return Number(db.prepare('INSERT INTO topics (name, area, post_id, pieces) VALUES (?, ?, ?, ?)').run(...values).lastInsertRowid);
}

// For scripts: { topic, area, post: 'address-of-the-post', short: { status, at, url, note } }. Changes only what it names.
export function mergeTopic(db, { topic, area, post, ...given }) {
  const wrong = Object.entries(given).find(([k, p]) => !Object.hasOwn(KINDS, k) || p?.status && !Object.hasOwn(STATES, p.status) || p?.at && Number.isNaN(Date.parse(p.at)));
  if (wrong) throw new Error(`"${topic}": cannot use ${wrong[0]} ${JSON.stringify(wrong[1])}`);
  const postId = post && db.prepare('SELECT id FROM posts WHERE slug = ?').get(post)?.id;
  if (post && !postId) throw new Error(`"${topic}": no post at ${post}`);
  const old = db.prepare('SELECT * FROM topics WHERE name = ? OR post_id = ?').get(topic ?? '', postId ?? 0), pieces = JSON.parse(old?.pieces ?? '{}');
  for (const [k, p] of Object.entries(given)) if (p) pieces[k] = { status: 'idea', ...pieces[k], ...p }; else delete pieces[k];
  return saveTopic(db, { name: topic ?? old?.name, area: area ?? old?.area, post_id: postId ?? old?.post_id, pieces }, old?.id);
}
