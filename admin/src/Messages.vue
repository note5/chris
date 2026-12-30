<template>
  <div class="text-h5 q-mb-md">Messages</div>
  <q-banner v-if="!email" class="bg-amber-1 q-mb-md rounded-borders">Email is not set up yet, so new messages only appear here.</q-banner>
  <q-list bordered separator class="rounded-borders">
    <q-expansion-item v-for="m in messages" :key="m.id" :label="m.subject || '(no subject)'" :caption="`${m.name}, ${new Date(m.created_at).toLocaleString()}`" :header-class="m.read_at ? '' : 'text-weight-bold'" :model-value="open === m.id" @update:model-value="v => (v || open === m.id) && router.push({ query: v ? { open: m.id } : {} })">
      <div class="q-pa-md"><p style="white-space: pre-wrap; overflow-wrap: anywhere">{{ m.body }}</p>
        <q-btn outline no-caps color="primary" :label="`Reply to ${m.email}`" :href="`mailto:${encodeURIComponent(m.email)}?subject=${encodeURIComponent('Re: ' + (m.subject || 'your message'))}`" />
        <q-btn flat no-caps color="negative" label="Delete" class="q-ml-sm" @click="remove(m)" /></div>
    </q-expansion-item>
    <q-item v-if="!messages.length"><q-item-section>No messages yet.</q-item-section></q-item>
  </q-list>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Dialog } from 'quasar';
import { api } from './api.js';

defineProps({ email: Boolean });
const emit = defineEmits(['changed']), messages = ref([]), route = useRoute(), router = useRouter();
const open = computed(() => Number(route.query.open)); // the message to show
const load = async () => { messages.value = await api('GET', '/messages'); emit('changed'); };
async function read(m) { if (!m.read_at) { await api('POST', `/messages/${m.id}/read`); m.read_at = new Date().toISOString(); emit('changed'); } }
const remove = m => Dialog.create({ message: `Delete the message from ${m.name}? This cannot be undone.`, ok: { label: 'Delete', noCaps: true, color: 'negative' }, cancel: { label: 'Cancel', noCaps: true, flat: true } })
  .onOk(async () => { await api('DELETE', `/messages/${m.id}`); await load(); });
watch([open, messages], () => { const m = messages.value.find(m => m.id === open.value); if (m) read(m).catch(() => {}); });
onMounted(load);
</script>
