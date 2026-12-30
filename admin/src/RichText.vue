<template>
  <div class="rich rounded-borders">
    <div v-if="editor" class="bar q-pa-xs">
      <div class="row items-center">
        <q-btn v-for="b in buttons" :key="b.tip" flat dense round :icon="b.icon" :aria-label="b.tip" :color="b.on?.() ? 'primary' : 'grey-8'" :class="{ 'bg-grey-3': b.on?.() }" @mousedown.prevent @click="b.run"><q-tooltip>{{ b.tip }}</q-tooltip></q-btn>
        <q-btn flat dense round icon="table_chart" color="grey-8" aria-label="Table"><q-tooltip>Table</q-tooltip>
          <q-menu auto-close><q-list dense><q-item v-for="[label, run, needs] in tableMenu" :key="label" clickable :disable="needs && !editor.isActive('table')" @click="run"><q-item-section>{{ label }}</q-item-section></q-item></q-list></q-menu></q-btn>
        <q-separator vertical inset class="q-mx-xs" />
        <q-btn flat dense no-caps color="primary" icon="add_photo_alternate" label="Add images" @click="fileEl.click()" />
        <q-btn flat dense no-caps color="primary" icon="photo_library" label="Uploaded" class="q-ml-sm" @click="openLibrary" />
        <q-spinner v-if="waiting" class="q-ml-sm" /><span v-if="waiting" class="text-caption q-ml-xs">Uploading {{ waiting }}</span>
      </div>
      <div v-if="pic" class="q-pa-sm q-mt-xs bg-grey-2 rounded-borders" data-test="picture">
        <div class="row items-center q-gutter-sm">
          <q-btn-toggle :model-value="place" no-caps unelevated dense padding="4px 10px" toggle-color="primary" color="white" text-color="primary" :options="places" @update:model-value="setPlace" />
          <q-checkbox v-if="place !== 'wide' && place !== 'inline'" dense :model-value="pic.look.includes('small')" label="Small" @update:model-value="setSmall" />
          <q-space /><q-btn flat dense no-caps color="negative" label="Remove" @click="editor.chain().focus().deleteSelection().run()" />
        </div>
        <div class="row q-col-gutter-sm q-mt-none">
          <field class="col-12 col-sm-6" :model-value="pic.alt" label="Description, for Google and screen readers" @update:model-value="v => change({ alt: v })" />
          <field class="col-12 col-sm-6" :model-value="pic.caption" label="Caption under the picture" @update:model-value="v => change({ caption: v })" />
        </div>
      </div>
    </div>
    <editor-content :editor="editor" />
    <input ref="fileEl" type="file" accept="image/*" multiple hidden @change="e => { addFiles([...e.target.files]); e.target.value = ''; }">

    <q-dialog v-model="library"><q-card style="width:860px;max-width:94vw">
      <q-card-section class="row items-center"><div class="text-h6 col">Uploaded images</div><q-btn color="primary" no-caps :disable="!picked.length" :label="picked.length > 1 ? `Add ${picked.length} images` : 'Add image'" @click="addPicked" /></q-card-section>
      <q-card-section class="scroll" style="max-height:66vh"><div class="row q-col-gutter-sm">
        <div v-for="i in images" :key="i.id" class="col-6 col-sm-3"><button type="button" class="choice" :class="{ on: picked.includes(i.url) }" @click="toggle(i.url)">
          <img :src="i.url" alt="" loading="lazy"><span class="ellipsis">{{ picked.includes(i.url) ? picked.indexOf(i.url) + 1 + '. ' : '' }}{{ i.name }}</span></button></div>
      </div><p v-if="!images.length">No images yet.</p></q-card-section>
    </q-card></q-dialog>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { Dialog, Notify } from 'quasar';
import { EditorContent, useEditor } from '@tiptap/vue-3';
import { NodeSelection } from '@tiptap/pm/state';
import { api, upload } from './api.js';
import Field from './Field.vue';
import { extensions, toHtml, toMarkdown } from './richtext.js';
import '../../app/static/prose.css';

const body = defineModel({ type: String }), emit = defineEmits(['uploading', 'unsafe']);
const fileEl = ref(), library = ref(false), images = ref([]), picked = ref([]), waiting = ref(0);
watch(waiting, n => emit('uploading', n));

// ----- uploads: a picture stands in the text while its file goes to the server, then gets the link -----
const files = new Map(), links = new Map(); // key: File, key: link once uploaded or '' if it failed
let next = 0, last = null;
const hold = file => { const key = `u${Date.now()}-${++next}`; files.set(key, file); return key; };
function settle(editor) {
  const tr = editor.state.tr, spots = [];
  editor.state.doc.descendants((n, pos) => { if (n.type.name === 'picture' && n.attrs.wait) spots.push([pos, n]); });
  for (const [pos, n] of spots.reverse()) {
    const url = links.get(n.attrs.wait);
    if (url) tr.setNodeMarkup(pos, null, { ...n.attrs, url, wait: null });
    else if (url === '') tr.delete(pos, pos + n.nodeSize);
  }
  if (tr.docChanged) editor.view.dispatch(tr.setMeta('addToHistory', false));
}
async function send(keys) {
  waiting.value += keys.length;
  for (const key of keys) {
    links.set(key, await upload(files.get(key)).catch(() => ''));
    files.delete(key); waiting.value--;
    if (editor.value && !editor.value.isDestroyed) settle(editor.value);
  }
}
const pictures = list => list.filter(f => f.type.startsWith('image/'));
function addFiles(list, pos) {
  const keys = pictures(list).map(hold);
  if (!keys.length) return;
  insert(keys.map(wait => ({ type: 'picture', attrs: { wait } })), pos);
  send(keys);
}
function insert(nodes, pos) {
  const { selection } = editor.value.state;
  // with a picture selected, new ones go after it instead of replacing it
  editor.value.chain().focus().insertContentAt(pos ?? (selection instanceof NodeSelection ? selection.to : { from: selection.from, to: selection.to }), nodes, { updateSelection: true }).run();
}

// Pasted pages and documents: image data becomes a file on the server, pictures on other sites are left out
function clean(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html'), keys = [];
  let left = 0;
  for (const img of doc.querySelectorAll('img')) {
    const src = img.getAttribute('src') ?? '', data = /^data:(image\/[\w.+-]+);base64,([\s\S]+)$/i.exec(src);
    if (data) {
      const key = hold(new File([Uint8Array.from(atob(data[2].replace(/\s/g, '')), c => c.charCodeAt(0))], 'pasted', { type: data[1] }));
      img.removeAttribute('src'); img.setAttribute('src', ''); img.dataset.wait = key; keys.push(key);
    } else if (img.dataset.wait || /^(https?:\/\/[^/]+)?\/images\/[\w-]+\.webp$/.test(src)) continue;
    else { img.remove(); left++; }
  }
  if (keys.length) setTimeout(() => send(keys));
  if (left) Notify.create({ message: `${left === 1 ? 'A picture was' : left + ' pictures were'} left out because ${left === 1 ? 'it is' : 'they are'} on another site. Save and drag the file in to keep it.`, timeout: 6000 });
  return doc.body.innerHTML;
}

const editor = useEditor({
  extensions, content: toHtml(body.value ?? ''),
  editorProps: {
    attributes: { class: 'prose', 'aria-label': 'Text' },
    transformPastedHTML: clean,
    handleDrop(view, e, _slice, moved) {
      const list = pictures([...e.dataTransfer?.files ?? []]);
      if (moved || !list.length) return false;
      e.preventDefault();
      addFiles(list, view.posAtCoords({ left: e.clientX, top: e.clientY })?.pos);
      return true;
    },
    handlePaste(_view, e) {
      const list = pictures([...e.clipboardData?.files ?? []]);
      if (!list.length || e.clipboardData.getData('text/plain').trim()) return false; // text copied from Word also carries a picture of itself
      addFiles(list);
      return true;
    },
  },
  onCreate: ({ editor }) => check(editor),
  onUpdate({ editor }) { settle(editor); body.value = last = toMarkdown(editor.state.doc); },
});
watch(body, v => { if (v !== last && editor.value) { last = v; editor.value.commands.setContent(toHtml(v ?? ''), { emitUpdate: false }); } });
onBeforeUnmount(() => editor.value?.destroy());

// Text the visual editor would change (raw HTML for example) is reported, so it can be edited as Markdown instead
async function check(editor) {
  const before = body.value ?? '';
  if (!before.trim()) return;
  let after;
  try { after = toMarkdown(editor.state.doc); } catch { return emit('unsafe'); }
  const [a, b] = await Promise.all([before, after].map(async t => (await api('POST', '/preview', { body: t })).html.replace(/\s+/g, ' ').replace(/> (?=<)| (?=<\/(?:p|li|t[dh]|h\d)>)/g, m => m.trim()).trim()));
  if (a !== b) emit('unsafe');
}

// ----- the selected picture -----
const pic = computed(() => { const s = editor.value?.state.selection; return s instanceof NodeSelection && s.node.type.name === 'picture' ? s.node.attrs : null; });
const places = [['', 'Full'], ['wide', 'Wide'], ['left', 'Left, text beside'], ['right', 'Right, text beside'], ['inline', 'In the sentence']].map(([value, label]) => ({ value, label }));
const place = computed(() => pic.value?.look.find(w => w !== 'small') ?? '');
const change = attrs => editor.value.commands.command(({ tr, state }) => {
  const at = state.selection.from;
  tr.setNodeMarkup(at, null, { ...state.selection.node.attrs, ...attrs }).setSelection(NodeSelection.create(tr.doc, at));
  return true;
});
const setPlace = p => change({ look: [p, p !== 'wide' && p !== 'inline' && pic.value.look.includes('small') && 'small'].filter(Boolean) });
const setSmall = on => change({ look: [place.value, on && 'small'].filter(Boolean) });

// ----- images already on the server -----
async function openLibrary() { images.value = await api('GET', '/images'); picked.value = []; library.value = true; }
const toggle = url => { picked.value = picked.value.includes(url) ? picked.value.filter(u => u !== url) : [...picked.value, url]; };
function addPicked() { library.value = false; insert(picked.value.map(url => ({ type: 'picture', attrs: { url } }))); }

// ----- the toolbar -----
const run = f => () => f(editor.value.chain().focus()).run();
const ask = (title, model, label) => new Promise(r => Dialog.create({ title, message: label, prompt: { model, outlined: true, dense: true }, ok: { label: 'OK', noCaps: true }, cancel: { label: 'Cancel', noCaps: true, flat: true } }).onOk(r).onDismiss(() => r(null)));
async function link() {
  const url = await ask('Link', editor.value.getAttributes('link').href ?? '', 'Address. Leave empty to remove the link.');
  if (url === null) return;
  const c = editor.value.chain().focus().extendMarkRange('link');
  if (!url.trim()) c.unsetLink().run();
  else if (editor.value.state.selection.empty && !editor.value.isActive('link')) c.insertContent({ type: 'text', text: url.trim(), marks: [{ type: 'link', attrs: { href: url.trim() } }] }).run();
  else c.setLink({ href: url.trim() }).run();
}
async function video() {
  const v = await ask('YouTube video', '', 'Link or video ID');
  if (v === null) return;
  const id = /(?:youtu\.be\/|shorts\/|embed\/|[?&]v=|^)([\w-]{11})(?![\w-])/.exec(v.trim())?.[1];
  if (id) editor.value.chain().focus().insertContent({ type: 'video', attrs: { id } }).run();
  else Notify.create({ type: 'negative', message: 'That is not a YouTube link or ID.' });
}
const on = (...a) => () => editor.value.isActive(...a);
const buttons = [
  { icon: 'undo', tip: 'Undo', run: run(c => c.undo()) }, { icon: 'redo', tip: 'Redo', run: run(c => c.redo()) },
  { icon: 'title', tip: 'Heading', run: run(c => c.toggleHeading({ level: 2 })), on: on('heading', { level: 2 }) },
  { icon: 'format_size', tip: 'Small heading', run: run(c => c.toggleHeading({ level: 3 })), on: on('heading', { level: 3 }) },
  { icon: 'format_bold', tip: 'Bold', run: run(c => c.toggleBold()), on: on('bold') },
  { icon: 'format_italic', tip: 'Italic', run: run(c => c.toggleItalic()), on: on('italic') },
  { icon: 'link', tip: 'Link', run: link, on: on('link') },
  { icon: 'format_list_bulleted', tip: 'Bullet list', run: run(c => c.toggleBulletList()), on: on('bulletList') },
  { icon: 'format_list_numbered', tip: 'Numbered steps', run: run(c => c.toggleOrderedList()), on: on('orderedList') },
  { icon: 'format_quote', tip: 'Quote', run: run(c => c.toggleBlockquote()), on: on('blockquote') },
  { icon: 'code', tip: 'Code in a sentence', run: run(c => c.toggleCode()), on: on('code') },
  { icon: 'data_object', tip: 'Code block', run: run(c => c.toggleCodeBlock()), on: on('codeBlock') },
  { icon: 'smart_display', tip: 'YouTube video', run: video },
];
const tableMenu = [['Insert table', run(c => c.insertTable({ rows: 3, cols: 3, withHeaderRow: true }))], ['Add row', run(c => c.addRowAfter()), true], ['Add column', run(c => c.addColumnAfter()), true],
  ['Delete row', run(c => c.deleteRow()), true], ['Delete column', run(c => c.deleteColumn()), true], ['Delete table', run(c => c.deleteTable()), true]];
</script>

<style>
@font-face{font-family:Franklin;src:url(/fonts/franklin.woff2) format("woff2");font-weight:100 900}
@font-face{font-family:"Source Serif";src:url(/fonts/serif.woff2) format("woff2");font-weight:200 900}
@font-face{font-family:"Source Serif";src:url(/fonts/serif-italic.woff2) format("woff2");font-weight:200 900;font-style:italic}
.rich{--navy:#102c45;--ink:#1b2329;--soft:#59646d;--rule:#d5dade;--side:24px;border:1px solid #c2c8cc}
.rich .bar{position:sticky;top:50px;z-index:5;background:#fff;border-bottom:1px solid var(--rule);border-radius:4px 4px 0 0}
.rich .prose{overflow-x:auto;min-height:420px;padding:28px max(var(--side),50% - 340px) 60px;color:var(--ink);outline:none}
.rich .prose p{margin:0 0 1em}.rich .prose :is(h1,h2,h3,h4){color:var(--navy);font-weight:600;line-height:1.25;letter-spacing:normal}.rich .prose h2:first-child{margin-top:0}
.rich .prose img{max-width:100%;height:auto}.rich .prose a{color:var(--navy);text-decoration:underline}.rich .prose :is(li,td,th)>p{margin:0}.rich .prose table{display:table}
.rich .prose .wide{width:100%;margin-left:0}.rich .prose .in-row{display:inline-block;vertical-align:top;margin:0 8px 8px 0;width:calc((100% - 8px*var(--n))/var(--n) - 5px)}
.rich .prose .new-line{display:block}.rich .prose .pic{cursor:grab}.rich .prose .pic.inline{display:inline;height:auto}.rich .prose .pic.inline img{display:inline-block;height:1.5em;width:auto;vertical-align:-.35em}
.rich .prose .ProseMirror-selectednode{outline:3px solid #3fae9f;outline-offset:3px}
.rich .prose .waiting{padding:20px;background:#eef1f3}.rich .prose .waiting img{display:none}
.rich .video-card{margin-block:1.4em;padding:16px 20px;background:var(--navy);color:#fff;font:15px Franklin,Arial,sans-serif}
.choice{display:block;width:100%;padding:4px;border:2px solid transparent;background:#f3f5f6;cursor:pointer;font:inherit;font-size:12.5px;text-align:left}.choice.on{border-color:#102c45}.choice img{display:block;width:100%;aspect-ratio:4/3;object-fit:contain}.choice span{display:block}
</style>
