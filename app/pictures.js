// Pictures in a post, shared by the site and the editor:
//   ![description](/images/x.webp "caption"){right small}
// The words in braces are optional: left, right, inline, wide, small. Pictures next to each other become a row.
const PIC = String.raw`!\[((?:\\.|[^\]\\])*)\]\(([^\s()]+)(?:\s+"((?:\\.|[^"\\])*)")?\)(?:\{([a-z ]*)\})?`;
const start = new RegExp('^' + PIC), WORDS = ['left', 'right', 'inline', 'wide', 'small'];
const plain = s => (s ?? '').replace(/\\(.)/g, '$1');
const read = m => ({ alt: plain(m[1]), url: m[2], caption: plain(m[3]), look: (m[4] ?? '').split(' ').filter(w => WORDS.includes(w)) });
export const beside = p => !p.look.some(w => w === 'left' || w === 'right' || w === 'inline'); // may join a row

export function pictureAt(src) {
  const m = start.exec(src);
  return m && { raw: m[0], ...read(m) };
}

const blank = s => s.replace(/[^\n]/g, ' ');
const noCode = text => text.replace(/^(```|~~~)[\s\S]*?^\1.*$/gm, blank).replace(/`[^`\n]+`/g, blank);

// Whether image data sits in the text itself instead of a link
export const hasImageData = text => /(\]\(|src\s*=\s*["']?)\s*<?data:/i.test(noCode(text));

// Every picture in the text with its position. Code samples are skipped.
export function findPictures(text) {
  return [...noCode(text).matchAll(new RegExp(PIC, 'g'))].map(m => ({ from: m.index, to: m.index + m[0].length, ...read(m) }));
}

export function writePicture({ alt = '', url, caption = '', look = [] }) {
  const one = s => s.replace(/\s+/g, ' ').trim();
  return `![${one(alt).replace(/[\\[\]]/g, '\\$&')}](${url}${one(caption) ? ` "${one(caption).replace(/[\\"]/g, '\\$&')}"` : ''})${look.length ? `{${look.join(' ')}}` : ''}`;
}
