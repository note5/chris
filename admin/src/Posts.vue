<template>
  <div v-if="!post">
    <div class="row items-center q-mb-md"><div class="text-h5 col">Posts</div><q-btn color="primary" no-caps icon="add" label="New post" to="/posts/new" /></div>
    <q-list bordered separator class="rounded-borders">
      <q-item v-for="p in posts" :key="p.id" :to="`/posts/${p.id}`">
        <q-item-section><q-item-label>{{ p.title }}</q-item-label><q-item-label caption>/blog/{{ p.slug }}</q-item-label></q-item-section>
        <q-item-section side><q-badge :color="state(p)[1]">{{ state(p)[0] }}</q-badge></q-item-section>
      </q-item>
      <q-item v-if="!posts.length"><q-item-section>No posts yet.</q-item-section></q-item>
    </q-list>
  </div>

  <div v-else @dragover.prevent @drop.prevent>
    <div class="row items-center q-gutter-sm q-mb-md">
      <q-btn flat no-caps icon="arrow_back" label="Posts" to="/posts" />
      <q-space />
      <q-btn v-if="post.id" flat no-caps color="negative" label="Delete" @click="remove" />
      <q-btn v-if="post.published" flat no-caps label="Unpublish" :disable="busy || !!uploading" @click="save(false)" />
      <q-btn v-else outline no-caps color="primary" label="Save draft" :disable="busy || !!uploading" @click="save(false)" />
      <q-btn color="primary" no-caps :label="post.published ? 'Save changes' : 'Publish'" :loading="busy" :disable="!!uploading" @click="save(true)" />
    </div>
    <div class="row q-col-gutter-md q-mb-md">
      <q-input v-model="post.title" class="col-12 col-md-6" outlined label="Title" maxlength="200" />
      <q-input v-model="post.slug" class="col-12 col-md-6" outlined label="Address" prefix="/blog/" hint="Leave empty to make it from the title" />
      <q-input v-model="post.summary" class="col-12 col-md-6" outlined autogrow label="Summary" counter maxlength="160" hint="Shown in lists, Google and link previews" />
      <q-input v-model="post.when" class="col-12 col-md-6" outlined stack-label type="datetime-local" label="Publish at (your time)" hint="Leave empty to publish right away. A later time schedules the post." />
      <div class="col-12 row items-center q-gutter-sm">
        <img v-if="post.cover" :src="post.cover" alt="Cover" height="60" class="rounded-borders">
        <q-btn outline no-caps color="primary" icon="image" :label="post.cover ? 'Change cover' : 'Add cover'" @click="fileEl.click()" />
        <q-btn v-if="post.cover" flat no-caps label="Remove cover" @click="post.cover = null" />
        <q-space />
        <q-btn-toggle :model-value="mode" no-caps unelevated toggle-color="primary" color="grey-3" text-color="primary" :disable="!!uploading" :options="[{ label: 'Write', value: 'write' }, { label: 'Markdown', value: 'markdown' }, { label: 'Preview', value: 'preview' }, { label: 'Phone preview', value: 'phone' }]" @update:model-value="v => router.push(view(v))" />
        <input ref="fileEl" type="file" accept="image/*" hidden @change="onCover">
      </div>
    </div>
    <rich-text v-if="mode === 'write'" :key="post.id ?? 'new'" v-model="post.body" @uploading="n => uploading = n" @unsafe="unsafe" />
    <q-input v-else-if="mode === 'markdown'" ref="bodyEl" v-model="post.body" outlined type="textarea" class="body" label="Markdown. Paste or drop images here." @paste="onPaste" @drop.prevent.stop="e => addImages(e.dataTransfer.files)" />
    <iframe v-else class="page" :class="mode" title="Preview" :srcdoc="page" @load="e => e.target.contentDocument.addEventListener('click', x => x.preventDefault())" />
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute, useRouter } from 'vue-router';
import { Dark, Dialog, Notify } from 'quasar';
import { api, upload } from './api.js';
import RichText from './RichText.vue';

const posts = ref([]), post = ref(null), page = ref(''), uploading = ref(0), busy = ref(false), bodyEl = ref(), fileEl = ref();
const route = useRoute(), router = useRouter();
const mode = computed(() => ['markdown', 'preview', 'phone'].includes(route.query.view) ? route.query.view : 'write');
const view = v => ({ query: v === 'write' ? {} : { view: v } });
let saved = '';

const load = async () => { posts.value = await api('GET', '/posts'); };
const dirty = () => !!post.value && JSON.stringify(post.value) !== saved;
const ask = (message, ok) => new Promise(r => Dialog.create({ message, ok: { label: ok, noCaps: true, color: 'negative' }, cancel: { label: 'Cancel', noCaps: true, flat: true } }).onOk(() => r(true)).onDismiss(() => r(false)));

const local = iso => iso ? new Date(new Date(iso) - new Date(iso).getTimezoneOffset() * 6e4).toISOString().slice(0, 16) : '';
const state = p => !p.published_at ? ['Draft', 'grey-6'] : new Date(p.published_at) > new Date() ? ['Scheduled ' + local(p.published_at).replace('T', ' '), 'accent'] : ['Published ' + local(p.published_at).slice(0, 10), 'secondary'];

function show(p) {
  post.value = { id: p?.id, title: p?.title ?? '', slug: p?.slug ?? '', summary: p?.summary ?? '', body: p?.body ?? '', cover: p?.cover ?? null, published: !!p?.published_at, when: local(p?.published_at) };
  saved = JSON.stringify(post.value);
}
// The address decides which post is open
watch(() => route.params.id, async id => {
  if (id && id === String(post.value?.id)) return; // a new post that was just saved
  post.value = null;
  if (id === 'new') return show();
  await load().catch(() => {});
  if (!id || id !== route.params.id) return;
  const p = posts.value.find(p => String(p.id) === id);
  if (p) show(p); else { Notify.create('That post is not here.'); router.replace('/posts'); }
}, { immediate: true });
async function mayLeave(to) {
  if (uploading.value) { Notify.create('Wait for the upload to finish.'); return false; }
  return to.params.id === route.params.id && to.path === route.path || !dirty() || ask('Leave without saving your changes?', 'Leave');
}
onBeforeRouteUpdate(mayLeave);
onBeforeRouteLeave(mayLeave);
async function save(published) {
  busy.value = true;
  try {
    const { id, when, ...p } = post.value;
    if (when && when !== JSON.parse(saved).when) p.publish_at = new Date(when).toISOString();
    show(await api(id ? 'PUT' : 'POST', id ? `/posts/${id}` : '/posts', { ...p, published }));
    if (!id) await router.replace({ path: `/posts/${post.value.id}`, query: route.query });
    Notify.create({ type: 'positive', message: !published ? 'Saved as a draft.' : new Date(post.value.when) > new Date() ? 'Saved. It will go out at the time you set.' : 'Saved. It is on the site.' });
  } catch { /* shown by api() */ }
  busy.value = false;
}
async function remove() {
  if (!(await ask(`Delete "${post.value.title}"? This cannot be undone.`, 'Delete'))) return;
  await api('DELETE', `/posts/${post.value.id}`); post.value = null; await router.replace('/posts');
}
async function onCover(e) {
  const [file] = e.target.files; e.target.value = '';
  if (file) post.value.cover = await upload(file);
}
function unsafe() {
  router.replace(view('markdown'));
  Notify.create({ message: 'This post has something the visual editor would change, so it opened as Markdown.', timeout: 6000 });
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

// The preview is the text in the site's own styles
watch([mode, () => post.value?.id, () => !!post.value], async ([m]) => {
  if (!post.value || m !== 'preview' && m !== 'phone') return;
  const { html } = await api('POST', '/preview', { body: post.value.body });
  page.value = `<!DOCTYPE html><html lang="en" data-theme="${Dark.isActive ? 'dark' : 'light'}"><meta charset="utf-8"><base href="${location.origin}/"><link rel="stylesheet" href="/site.css"><link rel="stylesheet" href="/prose.css"><div class="prose">${html}</div>`;
});
const warn = e => { if (dirty()) e.preventDefault(); };
onMounted(() => addEventListener('beforeunload', warn));
onBeforeUnmount(() => removeEventListener('beforeunload', warn));
</script>

<style>
.page{display:block;width:100%;height:80vh;border:1px solid #c2c8cc;background:#fff}.page.phone{width:390px;max-width:100%;margin:auto}
</style>
