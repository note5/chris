<template>
  <q-layout view="hHh lpR fFf">
    <template v-if="signedIn">
      <q-header class="bg-primary">
        <q-toolbar>
          <img src="/favicon.svg" alt="" height="34" class="q-mr-md">
          <q-tabs v-model="tab" no-caps shrink>
            <q-tab name="posts" label="Posts" />
            <q-tab name="images" label="Images" />
            <q-tab name="messages" label="Messages"><q-badge v-if="unread" color="accent" floating>{{ unread }}</q-badge></q-tab>
            <q-tab name="account" label="Passkeys" />
          </q-tabs>
          <q-space />
          <q-btn flat no-caps label="View site" href="/" target="_blank" class="gt-xs" />
          <q-btn flat round icon="logout" aria-label="Sign out" @click="signOut" />
        </q-toolbar>
      </q-header>
      <q-page-container>
        <q-page padding class="wrap">
          <Posts v-if="tab === 'posts'" />
          <Images v-else-if="tab === 'images'" />
          <Account v-else-if="tab === 'account'" />
          <Messages v-else :email="email" @changed="status" />
        </q-page>
      </q-page-container>
    </template>
    <q-page-container v-else-if="signedIn === false">
      <q-page class="flex flex-center bg-primary">
        <q-form class="bg-white q-pa-lg rounded-borders" style="width: 320px" @submit="signIn">
          <img src="/favicon.svg" alt="CCB Technologies" height="48" class="q-mb-md">
          <template v-if="!pending">
            <q-input v-model="user" label="Username or email" autocomplete="username" autocapitalize="none" spellcheck="false" outlined autofocus class="q-mb-sm" />
            <q-input v-model="password" type="password" label="Password" autocomplete="current-password" outlined />
            <q-btn type="submit" color="primary" no-caps label="Continue" class="full-width q-mt-md" :loading="busy" :disable="!user || !password" />
            <q-btn v-if="supported" outline color="primary" no-caps icon="key" label="Sign in with a passkey" class="full-width q-mt-sm" :loading="busyKey" @click="passkey" />
          </template>
          <template v-else>
            <p>Code sent to {{ sentTo }}</p>
            <q-input v-model="code" label="Code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" outlined autofocus />
            <q-btn type="submit" color="primary" no-caps label="Sign in" class="full-width q-mt-md" :loading="busy" :disable="code.trim().length !== 6" />
            <q-btn flat no-caps label="Back" class="full-width q-mt-sm" @click="pending = ''" />
          </template>
        </q-form>
      </q-page>
    </q-page-container>
  </q-layout>
</template>

<script setup>
import { onMounted, ref } from 'vue';
import { api, signedIn } from './api.js';
import Posts from './Posts.vue';
import Images from './Images.vue';
import Messages from './Messages.vue';
import Account from './Account.vue';
import { signInWithPasskey, supported } from './passkeys.js';

const tab = ref('posts'), user = ref(''), password = ref(''), code = ref(''), pending = ref(''), sentTo = ref(''), busyKey = ref(false), busy = ref(false), unread = ref(0), email = ref(false);

async function status() {
  const s = await api('GET', '/status').catch(() => null);
  if (s) { unread.value = s.unread; email.value = s.email; signedIn.value = true; }
}
async function signIn() {
  busy.value = true;
  try {
    if (pending.value) await api('POST', '/login/code', { pending: pending.value, code: code.value });
    else {
      const r = await api('POST', '/login', { user: user.value, password: password.value });
      password.value = code.value = '';
      if (r.pending) { pending.value = r.pending; sentTo.value = r.to; busy.value = false; return; }
    }
    pending.value = '';
    await status();
  } catch (e) { code.value = ''; if (/expired/.test(e.message)) pending.value = ''; }
  busy.value = false;
}
async function passkey() {
  busyKey.value = true;
  try { if (await signInWithPasskey()) await status(); } catch { /* shown by api() */ }
  busyKey.value = false;
}
async function signOut() { await api('POST', '/logout').catch(() => {}); signedIn.value = false; }
onMounted(status);
</script>

<style>
.wrap { max-width: 1240px; margin: 0 auto; }
.body textarea { font: 15px/1.6 ui-monospace, Menlo, monospace; height: 55vh !important; resize: vertical; }
</style>
