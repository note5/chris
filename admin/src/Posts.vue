<template>
  <div v-if="!post">
    <div class="row items-center q-mb-md"><div class="text-h5 col">Posts</div><q-btn color="primary" no-caps icon="add" label="New post" @click="open()" /></div>
    <q-list bordered separator class="rounded-borders">
      <q-item v-for="p in posts" :key="p.id" clickable @click="open(p)">
        <q-item-section><q-item-label>{{ p.title }}</q-item-label><q-item-label caption>/blog/{{ p.slug }}</q-item-label></q-item-section>
        <q-item-section side><q-badge :color="p.published_at ? 'secondary' : 'grey-6'">{{ p.published_at ? 'Published ' + p.published_at.slice(0, 10) : 'Draft' }}</q-badge></q-item-section>
      </q-item>
      <q-item v-if="!posts.length"><q-item-section>No posts yet.</q-item-section></q-item>
    </q-list>
  </div>

  <div v-else @dragover.prevent @drop.prevent="e => addImages(e.dataTransfer.files)">
    <div class="row items-center q-gutter-sm q-mb-md">
      <q-btn flat no-caps icon="arrow_back" label="Posts" @click="close" />
      <q-space />
      <q-btn v-if="post.id" flat no-caps color="negative" label="Delete" @click="remove" />
      <q-btn v-if="post.published" flat no-caps label="Unpublish" :disable="busy" @click="save(false)" />
      <q-btn v-else outline no-caps color="primary" label="Save draft" :disable="busy" @click="save(false)" />
      <q-btn color="primary" no-caps :label="post.published ? 'Save changes' : 'Publish'" :loading="busy" @click="save(true)" />
    </div>
    <div class="row q-col-gutter-md">
      <div class="col-12 col-md-6 q-gutter-y-md">
        <q-input v-model="post.title" outlined label="Title" maxlength="200" />
        <q-input v-model="post.slug" outlined label="Address" prefix="/blog/" hint="Leave empty to make it from the title" />
        <q-input v-model="post.summary" outlined autogrow label="Summary" counter maxlength="160" hint="Shown in lists, Google and link previews" />
        <div class="row items-center q-gutter-sm">
          <img v-if="post.cover" :src="post.cover" alt="Cover" height="60" class="rounded-borders">
          <q-btn outline no-caps color="primary" icon="image" :label="post.cover ? 'Change cover' : 'Add cover'" @click="pick(true)" />
          <q-btn v-if="post.cover" flat no-caps label="Remove cover" @click="post.cover = null" />
          <q-btn outline no-caps color="primary" icon="add_photo_alternate" label="Add image to text" @click="pick(false)" />
        </div>
        <q-input ref="bodyEl" v-model="post.body" outlined type="textarea" class="body" label="Text (Markdown). Paste or drop images here." @paste="onPaste" />
        <input ref="fileEl" type="file" accept="image/*" hidden @change="onPick">
      </div>
      <div class="col-12 col-md-6"><div class="text-caption text-grey-8">Preview</div><div class="text-h4 q-mb-md">{{ post.title }}</div><div class="preview text-body1" v-html="preview" /></div>
    </div>
  </div>
</template>

<script setup>
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { Dialog, Notify } from 'quasar';
import { api, upload } from './api.js';

const posts = ref([]), post = ref(null), preview = ref(''), busy = ref(false), bodyEl = ref(), fileEl = ref();
let saved = '', forCover = false, timer;

const load = async () => { posts.value = await api('GET', '/posts'); };
const dirty = () => !!post.value && JSON.stringify(post.value) !== saved;
const ask = (message, ok) => new Promise(r => Dialog.create({ message, ok: { label: ok, noCaps: true, color: 'negative' }, cancel: { label: 'Cancel', noCaps: true, flat: true } }).onOk(() => r(true)).onDismiss(() => r(false)));

function show(p) {
  post.value = { id: p?.id, title: p?.title ?? '', slug: p?.slug ?? '', summary: p?.summary ?? '', body: p?.body ?? '', cover: p?.cover ?? null, published: !!p?.published_at };
  saved = JSON.stringify(post.value);
}
const open = p => show(p);
async function close() {
  if (dirty() && !(await ask('Leave without saving your changes?', 'Leave'))) return;
  post.value = null; await load();
}
async function save(published) {
  busy.value = true;
  try {
    const { id, ...p } = post.value;
    show(await api(id ? 'PUT' : 'POST', id ? `/posts/${id}` : '/posts', { ...p, published }));
    Notify.create({ type: 'positive', message: published ? 'Saved. It is on the site.' : 'Saved as a draft.' });
  } catch { /* shown by api() */ }
  busy.value = false;
}
async function remove() {
  if (!(await ask(`Delete "${post.value.title}"? This cannot be undone.`, 'Delete'))) return;
  await api('DELETE', `/posts/${post.value.id}`); post.value = null; await load();
}
function pick(cover) { forCover = cover; fileEl.value.value = ''; fileEl.value.click(); }
async function onPick(e) {
  if (!forCover) return addImages(e.target.files);
  if (e.target.files[0]) post.value.cover = await upload(e.target.files[0]);
}
async function addImages(files) {
  for (const f of [...files].filter(x => x.type.startsWith('image/'))) {
    const url = await upload(f), el = bodyEl.value.getNativeElement(), at = el.selectionStart ?? post.value.body.length;
    const add = `\n![${f.name.replace(/\.\w+$/, '').replace(/[[\]]/g, '')}](${url})\n`;
    post.value.body = post.value.body.slice(0, at) + add + post.value.body.slice(at);
    await nextTick(); el.setSelectionRange(at + add.length, at + add.length);
  }
}
function onPaste(e) { if (e.clipboardData?.files.length) { e.preventDefault(); addImages(e.clipboardData.files); } }

watch(() => post.value?.body, body => {
  clearTimeout(timer);
  timer = setTimeout(async () => { preview.value = body ? (await api('POST', '/preview', { body })).html : ''; }, 300);
});
const warn = e => { if (dirty()) e.preventDefault(); };
onMounted(() => { load(); addEventListener('beforeunload', warn); });
onBeforeUnmount(() => { clearTimeout(timer); removeEventListener('beforeunload', warn); });
</script>
