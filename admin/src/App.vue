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
          <Messages v-else :email="email" @changed="status" />
        </q-page>
      </q-page-container>
    </template>
    <q-page-container v-else-if="signedIn === false">
      <q-page class="flex flex-center bg-primary">
        <q-form class="bg-white q-pa-lg rounded-borders" style="width: 320px" @submit="signIn">
          <img src="/favicon.svg" alt="CCB Technologies" height="48" class="q-mb-md">
          <q-input v-model="password" type="password" label="Password" autocomplete="current-password" outlined autofocus />
          <q-btn type="submit" color="primary" no-caps label="Sign in" class="full-width q-mt-md" :loading="busy" />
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

const tab = ref('posts'), password = ref(''), busy = ref(false), unread = ref(0), email = ref(false);

async function status() {
  const s = await api('GET', '/status').catch(() => null);
  if (s) { unread.value = s.unread; email.value = s.email; signedIn.value = true; }
}
async function signIn() {
  busy.value = true;
  try { await api('POST', '/login', { password: password.value }); password.value = ''; await status(); } catch { /* shown by api() */ }
  busy.value = false;
}
async function signOut() { await api('POST', '/logout').catch(() => {}); signedIn.value = false; }
onMounted(status);
</script>

<style>
.wrap { max-width: 1240px; margin: 0 auto; }
.preview img { max-width: 100%; border-radius: 12px; }
.preview pre { overflow-x: auto; background: #102c45; color: #dcecee; padding: 14px; border-radius: 10px; }
.preview h2 { font-size: 28px; line-height: 1.2; margin: 1em 0 .4em; } .preview h3 { font-size: 21px; line-height: 1.3; margin: 1em 0 .4em; }
.body textarea { font: 15px/1.6 ui-monospace, Menlo, monospace; height: 55vh !important; resize: vertical; }
</style>
