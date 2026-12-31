import { html, raw } from 'hono/html';
import { Marked } from 'marked';
import { beside, pictureAt } from './pictures.js';
import { roles, projects, skills } from './content.js';
import { without, fitted, SPAN, TOP } from './plug.js';

const SITE = 'https://ccb-technologies.co.ke';
const EMAIL = 'info@ccb-technologies.co.ke';
const version = Date.now().toString(36); // new on every start, so a new stylesheet is never served from cache

const date = iso => new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'Africa/Nairobi' });
const esc = s => s.replace(/[&<>"]/g, x => `&#${x.charCodeAt(0)};`);
const picture = (p, block) => {
  if (p.look.includes('inline')) return `<img class="inline" src="${esc(p.url)}" alt="${esc(p.alt)}"${p.caption ? ` title="${esc(p.caption)}"` : ''}>`;
  const [box, note] = block ? ['figure', 'figcaption'] : ['span', 'span']; // a figure cannot be inside a paragraph
  return `<${box} class="${['pic', ...p.look].join(' ')}"><img src="${esc(p.url)}" alt="${esc(p.alt)}">${p.caption ? `<${note} class="cap">${esc(p.caption)}</${note}>` : ''}</${box}>`;
};
const gap = t => t.type === 'br' || (t.type === 'text' && !t.raw.trim());
const marked = new Marked({ gfm: true, extensions: [{ name: 'pic', level: 'inline', start: s => s.match(/!\[/)?.index,
  tokenizer(src) { const p = pictureAt(src); return p ? { type: 'pic', ...p } : undefined; }, renderer: p => picture(p, false) }],
renderer: { heading({ tokens, depth }) {
  const text = this.parser.parseInline(tokens);
  return `<h${depth} id="${text.replace(/<[^>]*>|&[^;]*;/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}">${text}</h${depth}>\n`;
}, paragraph({ tokens }) {
  const block = tokens.every(t => gap(t) || (t.type === 'pic' && !t.look.includes('inline'))) && tokens.some(t => t.type === 'pic');
  let out = '';
  for (let i = 0; i < tokens.length; i++) {
    const row = [];
    let end = i;
    for (let j = i; j < tokens.length && (gap(tokens[j]) || (tokens[j].type === 'pic' && beside(tokens[j]))); j++) if (tokens[j].type === 'pic') { row.push(tokens[j]); end = j; }
    if (row.length > 1 && tokens[i].type === 'pic') { const box = block ? 'div' : 'span'; out += `<${box} class="pics">${row.map(p => picture({ ...p, look: [] }, block)).join('')}</${box}>`; i = end; }
    else out += tokens[i].type === 'pic' ? picture(tokens[i], block) : this.parser.parseInline([tokens[i]]);
  }
  return block ? out + '\n' : `<p>${out}</p>\n`;
} } });
// A line with only "youtube:VIDEO_ID" becomes the video. With a time after it, the post says when the video is out until then.
// size(id) gives a picture's width and height, so the page does not jump while it loads.
const sized = (s, size) => s.replace(/ src="\/images\/([\w-]+)\.webp"/g, (src, id) => { const at = size(id); return at ? `${src} width="${at.width}" height="${at.height}"` : src; });
export const markdown = (s, size = () => null) => sized(marked.parse(s.replace(/^youtube:([\w-]{11})(?: (\S+))?[ \t]*$/gm, (_, id, from) => new Date(from) > new Date()
  ? `\n*The video for this post comes out on ${date(from)}.*\n`
  : `\n<div class="video"><iframe src="https://www.youtube-nocookie.com/embed/${id}" title="Video" loading="lazy" allow="encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe></div>\n`)).replace(/<img /g, '<img loading="lazy" '), size);
// "Read more: [A](/blog/a), [B](/blog/b)" only shows the posts that are out. The others turn up by themselves on their day.
const readMore = (s, isOut) => s.replace(/<p>Read more: (.*)<\/p>\n?/g, (_, links) => {
  const out = links.split(/, (?=<a )/).filter(a => { const slug = /^<a href="\/blog\/([\w-]+)/.exec(a)?.[1]; return !slug || isOut(slug); });
  return out.length ? `<p class="more">Read more: ${out.join(', ')}</p>\n` : '';
});
// A long post starts with links to its sections
const contents = s => {
  const parts = [...s.matchAll(/<h2 id="([^"]+)">(.*)<\/h2>/g)];
  return parts.length < 8 ? s : s.replace('<h2 ', `<ul class="toc" aria-label="On this page">${parts.map(([, id, text]) => `<li><a href="#${id}">${text}</a></li>`).join('')}</ul>\n<h2 `);
};
export const article = (p, size, isOut) => contents(readMore(markdown(p.body, size), isOut));
const firstPicture = body => /!\[[^\]]*\]\((\/images\/[\w-]+\.webp)/.exec(body)?.[1];
const minutes = body => Math.max(1, Math.round(body.split(/\s+/).length / 220));
const jsonLd = o => raw(`<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`);
const xml = s => String(s).replace(/[&<>"']/g, x => `&#${x.charCodeAt(0)};`);
const me = { '@type': 'Person', name: 'Christopher Bartonjo', url: SITE + '/', sameAs: ['https://github.com/note5'] };

function page({ title, description, path, image, type = 'website', head = '', noindex = false }, body) {
  return html`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
${description ? html`<meta name="description" content="${description}"><meta property="og:description" content="${description}">` : ''}
${noindex ? raw('<meta name="robots" content="noindex">') : html`<link rel="canonical" href="${SITE}${path}"><meta property="og:url" content="${SITE}${path}">`}
<meta property="og:title" content="${title}"><meta property="og:type" content="${type}">
<meta property="og:image" content="${SITE}${image ?? '/share.png?v=3'}"><meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#102c45">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="alternate" type="application/rss+xml" title="Christopher Bartonjo" href="/feed.xml">
<link rel="preload" href="/fonts/franklin.woff2" as="font" type="font/woff2" crossorigin>
<script src="/site.js?v=${version}"></script>
<link rel="stylesheet" href="/site.css?v=${version}">
${head}
<script src="/umami/script.js" data-website-id="832a273a-007e-4dbe-82bb-af6bedf2be38" data-domains="ccb-technologies.co.ke" data-performance="true" defer></script>
<script src="/umami/recorder.js" data-website-id="832a273a-007e-4dbe-82bb-af6bedf2be38" defer></script>
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="top">
  <a class="logo" href="/"><img src="/favicon.svg" alt="Christopher Bartonjo, home" width="87" height="74"></a>
  <nav id="menu" popover aria-label="Main">
    <button class="menu" type="button" popovertarget="menu" popovertargetaction="hide" aria-label="Close menu"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg></button>
    <a href="/blog">Blog</a><a href="/#work">Work</a><a href="/#experience">Experience</a><a href="/#skills">Skills</a><a href="/contact">Contact</a>
  </nav>
  <button class="theme" type="button" aria-label="Switch between light and dark"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/></svg></button>
  <button class="menu" type="button" popovertarget="menu" aria-label="Menu"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M3 6h18M3 12h18M3 18h18"/></svg></button>
</header>
<main id="main">${body}</main>
<footer>
  <p>© ${new Date().getFullYear()} Christopher Bartonjo</p>
  <p><a id="contact" href="/contact">Contact</a> <a href="/ChristopherBartonjoResume.pdf">CV (PDF)</a> <a href="/feed.xml">RSS feed</a></p>
</footer>
</body>
</html>`;
}

const linked = (name, link) => link ? html`<a href="${link}" rel="noopener">${name}</a>` : name;
const entry = (p, h) => html`<li><time datetime="${p.published_at}">${date(p.published_at)}</time><div><${h}><a href="/blog/${p.slug}">${p.title}</a></${h}><p>${p.summary}</p></div></li>`;

const down = v => `${((TOP - v) / TOP * 100).toFixed(1)}%`;
const trace = (name, { path, peak }) => html`<div class="trace ${name}"><svg viewBox="0 0 ${SPAN} ${TOP}" preserveAspectRatio="none" aria-hidden="true"><path d="${path}"/></svg></div>
    <b class="peak ${name}" style="left:${(peak.t / SPAN * 100).toFixed(1)}%;top:${down(peak.v)}">${Math.round(peak.v)} V</b>`;
const card = (p, size) => {
  const pic = p.cover ?? firstPicture(p.body);
  return html`<li>${pic ? html`<a class="shot" href="/blog/${p.slug}" tabindex="-1" aria-hidden="true">${raw(sized(`<img loading="lazy" src="${esc(pic)}" alt="">`, size))}</a>` : ''}<h3><a href="/blog/${p.slug}">${p.title}</a></h3><p>${p.summary}</p></li>`;
};

export function home(posts, size) {
  return page({
    title: 'Christopher Bartonjo - Mechatronic Engineer, Full Stack & AI', path: '/',
    description: 'Christopher Bartonjo, mechatronic engineer, full stack and AI developer. Circuit boards, firmware, IoT platforms, AI, web and GIS applications.',
    head: jsonLd({ '@context': 'https://schema.org', ...me, jobTitle: 'Mechatronic Engineer, Full Stack and AI Developer', email: EMAIL }),
  }, html`
<section class="hero">
  <div class="ask">
    <h1>24&nbsp;V supply, 30&nbsp;V&nbsp;chip. Is&nbsp;it&nbsp;safe?</h1>
    <p class="say">It looks safe on paper. Plug it in and watch the voltage at the chip.</p>
  </div>
  <div class="plug" data-step="0">
    <div class="plot">
      <p class="line limit" style="top:${down(30)}">30 V, the chip dies above this</p>
      <p class="line" style="top:${down(24)}">24 V supply</p>
      ${trace('bare', without)}
      ${trace('fixed', fitted)}
    </div>
    <p class="scale">Voltage at the chip in the first ${SPAN} millionths of a second. Simulated.</p>
    <p class="told" aria-live="polite"></p>
    <p class="acts"><button class="btn" type="button" data-umami-event="Plug it in">Plug it in</button><a href="/blog/why-plugging-in-24v-can-kill-a-chip">Why this happens</a></p>
  </div>
  <div class="who">
    <p>I'm Christopher Bartonjo, a mechatronic engineer, full stack and AI developer. I design circuit boards and firmware, and build the software that uses their data.</p>
    <p class="acts"><a href="#work">See my work</a><a href="/contact">Get in touch</a></p>
  </div>
</section>

${posts.length ? html`<section class="band" id="writing">
  <h2>From the blog</h2>
  <div><ul class="cards">${posts.map(p => card(p, size))}</ul><p class="after"><a href="/blog">All posts</a></p></div>
</section>` : ''}

<section class="band" id="work">
  <h2>Selected work</h2>
  <ul class="rows work">${projects.map(p => html`<li><div><h3>${linked(p.name, p.link)}</h3><p class="note">${p.year}</p></div><p>${p.description}</p><p class="note">${p.technologies.join(', ')}</p></li>`)}</ul>
</section>

<section class="band" id="about">
  <h2>About</h2>
  <div class="cols">
    <div>
      <p>My work covers embedded electronics, IoT infrastructure, and web and GIS applications, from the circuit board and its firmware to the platform people use every day.</p>
      <p>I run an independent engineering consultancy and take on hardware, software, or both.</p>
    </div>
    <dl>
      <div><dt>Academic background</dt><dd>MSc Artificial Intelligence<br>BSc Mechatronic Engineering</dd></div>
    </dl>
  </div>
</section>

<section class="band" id="experience">
  <h2>Experience</h2>
  <div>
    <ol class="rows roles">${roles.map(r => html`<li><p class="note">${r.period}</p><div><h3>${r.title}</h3><p>${r.description}</p></div></li>`)}</ol>
    <p class="after">You can also <a href="/ChristopherBartonjoResume.pdf">read my CV</a> as a PDF.</p>
  </div>
</section>

<section class="band" id="skills">
  <h2>Skills</h2>
  <div class="skills">${skills.map(k => html`<div><h3>${k.name}</h3><ul>${k.skills.map(x => html`<li>${x}</li>`)}</ul></div>`)}</div>
</section>`);
}

export const contact = () => page({ title: 'Contact - Christopher Bartonjo', path: '/contact', description: 'Get in touch with Christopher Bartonjo about circuit boards, firmware, IoT platforms, AI, web and GIS work.' }, html`
<section class="title full">
  <h1>Contact</h1>
  <p>Hardware, software or both. Tell me what you are working on.</p>
  <div class="cols">
    <form method="post" action="/contact">
      <label>Your name <input name="name" autocomplete="name" maxlength="120" required></label>
      <label>Your email <input name="email" type="email" autocomplete="email" maxlength="200" required></label>
      <label class="wide">Subject <input name="subject" maxlength="200"></label>
      <label class="wide">Message <textarea name="message" rows="5" maxlength="10000" required></textarea></label>
      <label class="trap" aria-hidden="true">Leave this empty <input name="website" tabindex="-1" autocomplete="off"></label>
      <button class="btn">Send message</button>
    </form>
    <dl>
      <div><dt>Email</dt><dd><a href="mailto:${EMAIL}">${EMAIL}</a></dd></div>
      <div><dt>Phone</dt><dd><a href="tel:+254736421775">+254 736 421 775</a></dd></div>
      <div><dt>GitHub</dt><dd><a href="https://github.com/note5" rel="me noopener">github.com/note5</a></dd></div>
    </dl>
  </div>
</section>`);

export const blog = posts => page({ title: 'Blog - Christopher Bartonjo', path: '/blog', description: 'Notes by Christopher Bartonjo on electronics, firmware, IoT and software.',
  head: jsonLd({ '@context': 'https://schema.org', '@type': 'Blog', name: 'Blog - Christopher Bartonjo', url: SITE + '/blog', author: me }) }, html`
<section class="title mid far"><h1>Blog</h1><p>Notes on electronics, firmware, IoT and software.</p></section>
<section class="list mid far">${posts.length ? html`<ul class="rows posts">${posts.map(p => entry(p, 'h2'))}</ul>` : html`<p>The first post is on its way.</p>`}</section>`);

export const post = (p, size, isOut) => page({
  title: p.title.length > 42 ? p.title : `${p.title} - Christopher Bartonjo`, // Google cuts longer ones
  path: `/blog/${p.slug}`, description: p.summary, image: p.cover ?? firstPicture(p.body), type: 'article',
  head: html`<link rel="stylesheet" href="/prose.css?v=${version}">${jsonLd({ '@context': 'https://schema.org', '@type': 'BlogPosting', headline: p.title, description: p.summary, datePublished: p.published_at,
    dateModified: p.updated_at, author: me, mainEntityOfPage: `${SITE}/blog/${p.slug}`, image: SITE + (p.cover ?? firstPicture(p.body) ?? '/share.png') })}`,
}, html`
<article>
  <header class="title mid"><h1>${p.title}</h1><p><time datetime="${p.published_at}">${date(p.published_at)}</time>, ${minutes(p.body)} min read</p></header>
  <div class="prose">${p.cover ? raw(sized(`<img src="${esc(p.cover)}" alt="${esc(p.title)}">`, size)) : ''}${raw(article(p, size, isOut))}
  <p class="end"><a href="/blog">All posts</a></p></div>
</article>`);

export const notice = (title, body) => page({ title, noindex: true }, html`
<section class="title full"><h1>${title}</h1><p>${body}</p><p class="acts"><a class="btn" href="/">Go to the home page</a></p></section>`);

export const feed = posts => `<?xml version="1.0" encoding="utf-8"?>
<rss version="2.0"><channel><title>Christopher Bartonjo</title><link>${SITE}/blog</link><description>Notes on electronics, firmware, IoT and software.</description>
${posts.map(p => `<item><title>${xml(p.title)}</title><link>${SITE}/blog/${p.slug}</link><guid>${SITE}/blog/${p.slug}</guid><pubDate>${new Date(p.published_at).toUTCString()}</pubDate><description>${xml(p.summary)}</description></item>`).join('\n')}
</channel></rss>`;

export const sitemap = posts => `<?xml version="1.0" encoding="utf-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${SITE}/</loc></url><url><loc>${SITE}/blog</loc></url><url><loc>${SITE}/contact</loc></url>
${posts.map(p => `<url><loc>${SITE}/blog/${p.slug}</loc><lastmod>${p.updated_at.slice(0, 10)}</lastmod></url>`).join('\n')}</urlset>`;
