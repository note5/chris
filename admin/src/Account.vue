<template>
  <div class="row items-center q-mb-sm"><div class="text-h5 col">Passkeys</div><q-btn v-if="supported" color="primary" no-caps icon="add" label="Add a passkey" :loading="busy" @click="add" /></div>
  <p class="text-grey-8">A passkey signs you in with Touch ID, Face ID or the device PIN. No password and no code.</p>
  <q-list v-if="keys.length" bordered separator class="rounded-borders">
    <q-item v-for="k in keys" :key="k.id"><q-item-section avatar><q-icon name="key" /></q-item-section>
      <q-item-section><q-item-label>{{ k.name }}</q-item-label><q-item-label caption>Added {{ day(k.created_at) }}{{ k.used_at ? ', last used ' + day(k.used_at) : '' }}</q-item-label></q-item-section>
      <q-item-section side><q-btn flat round icon="delete" aria-label="Remove" @click="remove(k)" /></q-item-section></q-item>
  </q-list>
  <p v-else>No passkeys yet.</p>
</template>

<script setup>
import { onMounted, ref } from 'vue';
import { Dialog } from 'quasar';
import { api } from './api.js';
import { addPasskey, supported } from './passkeys.js';

const keys = ref([]), busy = ref(false);
const day = t => new Date(t).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
const buttons = ok => ({ ok: { label: ok, noCaps: true }, cancel: { label: 'Cancel', noCaps: true, flat: true } });
const guess = () => (/iPhone|iPad|Android|Mac|Windows/.exec(navigator.userAgent)?.[0] ?? 'My device');
const add = () => Dialog.create({ title: 'Add a passkey', message: 'Name of this device', prompt: { model: guess(), outlined: true, dense: true }, ...buttons('Continue') }).onOk(async name => {
  busy.value = true;
  try { keys.value = await addPasskey(name) || keys.value; } catch { /* shown by api() */ }
  busy.value = false;
});
const remove = k => Dialog.create({ message: `Remove the passkey "${k.name}"? It will no longer sign you in here.`, ...buttons('Remove') }).onOk(async () => { keys.value = await api('DELETE', `/passkeys/${k.id}`); });
onMounted(async () => { keys.value = await api('GET', '/passkeys'); });
</script>
