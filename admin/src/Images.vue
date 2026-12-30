<template>
  <div class="row items-center q-mb-md"><div class="text-h5 col">Images</div><q-toggle :model-value="unused" @update:model-value="v => router.push({ query: v ? { unused: 1 } : {} })" label="Only unused" class="q-mr-md" />
    <q-btn color="primary" no-caps icon="upload" label="Upload" @click="fileEl.click()" /><input ref="fileEl" type="file" accept="image/*" multiple hidden @change="add"></div>
  <div class="row q-col-gutter-md">
    <div v-for="i in shown" :key="i.id" class="col-6 col-sm-4 col-md-3">
      <q-card flat bordered><q-img :src="i.url" :ratio="4 / 3" :alt="i.name" />
        <q-card-section class="q-pa-sm"><div class="ellipsis">{{ i.name }}</div><div class="text-caption text-grey-8">{{ i.width }} x {{ i.height }}, {{ Math.round(i.bytes / 1024) }} KB</div><div class="text-caption ellipsis" :class="i.used.length ? 'text-grey-8' : 'text-negative'">{{ i.used.length ? 'Used in ' + i.used.join(', ') : 'Not used in any post' }}</div></q-card-section>
        <q-card-actions><q-btn flat no-caps label="Copy address" @click="copy(i.url)" /><q-space /><q-btn flat round icon="delete" aria-label="Delete" @click="remove(i)" /></q-card-actions></q-card>
    </div>
  </div>
  <p v-if="!shown.length">{{ unused ? 'Every image is used.' : 'No images yet.' }}</p>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Dialog, Notify, copyToClipboard } from 'quasar';
import { api, upload } from './api.js';

const images = ref([]), fileEl = ref(), route = useRoute(), router = useRouter(), unused = computed(() => 'unused' in route.query);
const shown = computed(() => images.value.filter(i => !unused.value || !i.used.length));
const load = async () => { images.value = await api('GET', '/images'); };
async function add(e) { try { for (const f of e.target.files) await upload(f); } finally { e.target.value = ''; await load(); } }
const copy = url => copyToClipboard(url).then(() => Notify.create('Copied'));
const remove = i => Dialog.create({ message: `Delete ${i.name}? This cannot be undone.`, ok: { label: 'Delete', noCaps: true, color: 'negative' }, cancel: { label: 'Cancel', noCaps: true, flat: true } })
  .onOk(async () => { await api('DELETE', `/images/${i.id}`); await load(); });
onMounted(load);
</script>
