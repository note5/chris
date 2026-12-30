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
        <q-form class="signin" @submit="signIn">
          <img src="/favicon.svg" alt="" height="64">
          <template v-if="!pending">
            <label for="user">Username or email</label>
            <q-input v-model="user" for="user" autocomplete="username" autocapitalize="none" spellcheck="false" dark dense outlined color="mint" autofocus />
            <label for="password">Password</label>
            <q-input v-model="password" for="password" type="password" autocomplete="current-password" dark dense outlined color="mint" />
            <q-btn type="submit" unelevated color="mint" text-color="primary" no-caps label="Continue" class="full-width q-mt-lg" :loading="busy" :disable="!user || !password" />
            <q-btn v-if="supported" flat no-caps icon="key" label="Sign in with a passkey" class="full-width q-mt-sm" :loading="busyKey" @click="passkey" />
          </template>
          <template v-else>
            <p class="text-center">Code sent to {{ sentTo }}</p>
            <label for="code">Code</label>
            <q-input v-model="code" for="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" dark dense outlined color="mint" autofocus />
            <q-btn type="submit" unelevated color="mint" text-color="primary" no-caps label="Sign in" class="full-width q-mt-lg" :loading="busy" :disable="code.trim().length !== 6" />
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
.bg-mint { background: #8de6da !important; }
.text-mint { color: #8de6da !important; }
.signin { width: 300px; color: #dbe4eb; }
.signin > img { display: block; margin: 0 auto 20px; }
.signin label:not(.q-field) { display: block; margin: 14px 0 5px; font-size: 14px; }
.signin input:-webkit-autofill { -webkit-text-fill-color: #fff; caret-color: #fff; transition: background-color 9999s; }
</style>
