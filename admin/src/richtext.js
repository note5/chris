// The visual editor's document, read from and written back to Markdown.
import { Extension, Node, mergeAttributes } from '@tiptap/vue-3';
import StarterKit from '@tiptap/starter-kit';
import { TableKit } from '@tiptap/extension-table';
import { Plugin } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { MarkdownSerializer, defaultMarkdownSerializer } from 'prosemirror-markdown';
import { Marked } from 'marked';
import { beside, pictureAt, writePicture } from '../../app/pictures.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, x => `&#${x.charCodeAt(0)};`);
const own = src => /^(?:https?:\/\/[^/]+)?(\/images\/[\w-]+\.webp)$/.exec(src ?? '')?.[1];

// ----- Markdown to HTML the editor can read -----
const marked = new Marked({ gfm: true, extensions: [{ name: 'pic', level: 'inline', start: s => s.match(/!\[/)?.index,
  tokenizer(src) { const p = pictureAt(src); return p ? { type: 'pic', ...p } : undefined; },
  renderer: p => `<img src="${esc(p.url)}" alt="${esc(p.alt)}" data-caption="${esc(p.caption)}" data-look="${p.look.join(' ')}">` }] });
export const toHtml = md => marked.parse(md.replace(/^youtube:([\w-]{11})(?: (\S+))?[ \t]*$/gm, (_, id, from) => `\n<div data-video="${id}" data-from="${esc(from)}"></div>\n`));

// ----- the document -----
const Picture = Node.create({
  name: 'picture', group: 'inline', inline: true, atom: true, draggable: true,
  addAttributes: () => Object.fromEntries([['url', null], ['alt', ''], ['caption', ''], ['look', []], ['wait', null]].map(([k, d]) => [k, { default: d, rendered: false }])),
  parseHTML: () => [{ tag: 'img[src]', getAttrs: el => ({ url: own(el.getAttribute('src')) ?? el.getAttribute('src'), alt: el.alt, caption: el.dataset.caption ?? '',
    look: (el.dataset.look ?? '').split(' ').filter(Boolean), wait: el.dataset.wait ?? null }) }],
  renderHTML({ node: { attrs: a } }) {
    // copying inside the editor keeps the caption and placement
    const img = ['img', { src: a.url ?? '', alt: a.alt, 'data-caption': a.caption, 'data-look': a.look.join(' '), ...(a.wait && { 'data-wait': a.wait }) }];
    return ['span', { class: ['pic', ...a.look, !a.url && 'waiting'].filter(Boolean).join(' ') }, a.url ? img : ['span', { class: 'cap' }, 'Uploading...', img],
      ...(a.caption && !a.look.includes('inline') ? [['span', { class: 'cap' }, a.caption]] : [])];
  },
});

const Video = Node.create({
  name: 'video', group: 'block', atom: true, draggable: true,
  addAttributes: () => ({ id: { default: '', rendered: false }, from: { default: '', rendered: false } }),
  parseHTML: () => [{ tag: 'div[data-video]', getAttrs: el => ({ id: el.dataset.video, from: el.dataset.from ?? '' }) }],
  renderHTML: ({ node: { attrs: a } }) => ['div', mergeAttributes({ class: 'video-card', 'data-video': a.id, 'data-from': a.from }),
    `YouTube video ${a.id}` + (a.from ? `, shown from ${new Date(a.from).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}` : '')],
});

// Pictures next to each other share a row, as on the site
const Rows = Extension.create({ name: 'rows', addProseMirrorPlugins: () => [new Plugin({ props: { decorations({ doc }) {
  const found = [];
  doc.descendants((block, at) => {
    if (!block.isTextblock) return true;
    let row = [];
    const newLine = side => Decoration.widget(side < 0 ? row[0][0] : row.at(-1)[1], () => Object.assign(document.createElement('span'), { className: 'new-line' }), { side, key: 'line' + side });
    const end = () => {
      if (row.length > 1) found.push(newLine(-1), newLine(1), ...row.map(([from, to]) => Decoration.node(from, to, { class: 'in-row', style: `--n:${Math.min(row.length, 4)}` })));
      row = [];
    };
    block.forEach((n, offset) => {
      if (n.type.name === 'picture' && beside(n.attrs)) row.push([at + 1 + offset, at + 1 + offset + n.nodeSize]);
      else if (!(n.isText && !n.text.trim()) && n.type.name !== 'hardBreak') end();
    });
    end();
    return false;
  });
  return DecorationSet.create(doc, found);
} } })] });

export const extensions = [
  StarterKit.configure({ heading: { levels: [1, 2, 3, 4] }, underline: false, link: { openOnClick: false, defaultProtocol: 'https' }, dropcursor: { color: '#102c45', width: 3 } }),
  TableKit.configure({ table: { resizable: false } }), Picture, Video, Rows,
];

// ----- the document to Markdown -----
const base = defaultMarkdownSerializer;
const serializer = new MarkdownSerializer({
  ...Object.fromEntries(['blockquote', 'heading', 'paragraph'].map(k => [k, base.nodes[k]])),
  text: base.nodes.text,
  codeBlock: (s, n) => base.nodes.code_block(s, { ...n, textContent: n.textContent, attrs: { params: n.attrs.language ?? '' } }),
  bulletList: (s, n) => s.renderList(n, '  ', () => '- '),
  orderedList(s, n) { const first = n.attrs.start ?? 1; s.renderList(n, '   ', i => `${first + i}. `); },
  listItem: (s, n) => s.renderContent(n),
  horizontalRule: (s, n) => { s.write('---'); s.closeBlock(n); },
  hardBreak: s => s.write('\\\n'),
  picture: (s, n) => { if (n.attrs.url) s.write(writePicture(n.attrs)); },
  video: (s, n) => { s.write(`youtube:${n.attrs.id}${n.attrs.from ? ' ' + n.attrs.from : ''}`); s.closeBlock(n); },
  table(s, n) {
    n.forEach((row, _, r) => {
      row.forEach((cell, _o, c) => {
        s.write(c ? ' | ' : '| ');
        const at = s.out.length;
        cell.forEach((p, _p, i) => { if (i) s.out += ' '; if (p.isTextblock) s.renderInline(p); });
        s.out = s.out.slice(0, at) + s.out.slice(at).replace(/\\?\n/g, ' ').replace(/\|/g, '\\|');
      });
      s.write(' |'); s.ensureNewLine();
      if (!r) { s.write('|' + '---|'.repeat(row.childCount)); s.ensureNewLine(); }
    });
    s.closeBlock(n);
  },
}, {
  bold: base.marks.strong, italic: { ...base.marks.em, open: '*', close: '*' }, code: base.marks.code, link: base.marks.link,
  strike: { open: '~~', close: '~~', mixable: true, expelEnclosingWhitespace: true },
}, { hardBreakNodeName: 'hardBreak', escapeExtraCharacters: /<|&(?=#?\w+;)/g }); // typed < and &lt; stay text
export const toMarkdown = doc => serializer.serialize(doc, { tightLists: true }).trim() + '\n';
