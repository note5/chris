<template>
  <div class="text-h5 q-mb-sm">Password</div>
  <p class="text-grey-8">Changing it signs out your other devices. If you forgot the current one, sign out and choose "Forgot password?".</p>
  <q-form class="password q-mb-xl" @submit="change">
    <input type="text" autocomplete="username" hidden>
    <field v-model="current" label="Current password" type="password" autocomplete="current-password" />
    <field v-model="password" label="New password" type="password" autocomplete="new-password" hint="12 characters or more" />
    <field v-model="again" label="New password again" type="password" autocomplete="new-password" :error="!!again && again !== password" error-message="The two are not the same" />
    <q-btn type="submit" color="primary" no-caps label="Change password" :loading="saving" :disable="!current || password.length < 12 || again !== password" />
  </q-form>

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
import { Dialog, Notify } from 'quasar';
import { api } from './api.js';
import Field from './Field.vue';
import { addPasskey, supported } from './passkeys.js';

const keys = ref([]), busy = ref(false), saving = ref(false), current = ref(''), password = ref(''), again = ref('');
async function change() {
  saving.value = true;
  try {
    await api('POST', '/password', { current: current.value, password: password.value });
    current.value = password.value = again.value = '';
    Notify.create({ type: 'positive', message: 'Password changed. Other devices are signed out.' });
  } catch { /* shown by api() */ }
  saving.value = false;
}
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

<style>
.password { max-width: 340px; }
.password .field { margin-bottom: 10px; }
</style>
