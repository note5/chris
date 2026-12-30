<template>
  <q-layout view="hHh lpR fFf">
    <template v-if="signedIn">
      <q-header class="navy">
        <q-toolbar>
          <q-btn flat round icon="menu" aria-label="Menu" class="lt-sm" @click="menu = true" />
          <img src="/favicon.svg" alt="" height="34" class="q-mr-md">
          <q-tabs no-caps shrink class="gt-xs">
            <q-route-tab v-for="[to, label] in pages" :key="to" :to="to" :label="label"><q-badge v-if="to === '/messages' && unread" color="accent" floating>{{ unread }}</q-badge></q-route-tab>
          </q-tabs>
          <q-space />
          <q-btn v-for="[href, label] in links" :key="href" flat no-caps :label="label" :href="href" target="_blank" class="gt-xs" />
          <q-btn flat round :icon="$q.dark.isActive ? 'light_mode' : 'dark_mode'" :aria-label="$q.dark.isActive ? 'Light mode' : 'Dark mode'" @click="switchDark" />
          <q-btn flat round icon="logout" aria-label="Sign out" @click="signOut" />
        </q-toolbar>
      </q-header>
      <q-drawer v-model="menu" overlay behavior="mobile" :width="260" class="navy side">
        <q-list>
          <q-item v-for="[to, label] in pages" :key="to" :to="to" @click="menu = false"><q-item-section>{{ label }}</q-item-section>
            <q-item-section v-if="to === '/messages' && unread" side><q-badge color="accent">{{ unread }}</q-badge></q-item-section></q-item>
          <q-item v-for="[href, label] in links" :key="href" clickable tag="a" :href="href" target="_blank"><q-item-section>{{ label }}</q-item-section></q-item>
        </q-list>
      </q-drawer>
      <q-page-container>
        <q-page padding class="wrap">
          <router-view v-slot="{ Component, route }">
            <component :is="Component" v-bind="route.path === '/messages' ? { email, onChanged: status } : {}" />
          </router-view>
        </q-page>
      </q-page-container>
    </template>
    <q-page-container v-else-if="signedIn === false">
      <q-page class="flex flex-center navy">
        <q-form class="signin" @submit="signIn">
          <img src="/favicon.svg" alt="" height="64">
          <template v-if="forgot">
            <template v-if="!pending">
              <p class="text-center">A code to set a new password goes to your email.</p>
              <field v-model="user" label="Username or email" autocomplete="username" autocapitalize="none" spellcheck="false" dark color="mint" autofocus />
              <q-btn type="submit" unelevated color="mint" no-caps label="Email me a code" class="full-width q-mt-lg" :loading="busy" :disable="!user" />
            </template>
            <template v-else>
              <p class="text-center">If that name is right, a code is on its way to your email.</p>
              <field v-model="code" label="Code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" dark color="mint" autofocus />
              <field v-model="password" label="New password" type="password" autocomplete="new-password" hint="12 characters or more" dark color="mint" />
              <field v-model="again" label="New password again" type="password" autocomplete="new-password" :error="!!again && again !== password" error-message="The two are not the same" dark color="mint" />
              <q-btn type="submit" unelevated color="mint" no-caps label="Set password and sign in" class="full-width q-mt-lg" :loading="busy" :disable="code.trim().length !== 6 || password.length < 12 || again !== password" />
            </template>
            <q-btn flat no-caps label="Back" class="full-width q-mt-sm" @click="restart(false)" />
          </template>
          <template v-else-if="!pending">
            <field v-model="user" label="Username or email" autocomplete="username" autocapitalize="none" spellcheck="false" dark color="mint" autofocus />
            <field v-model="password" label="Password" type="password" autocomplete="current-password" dark color="mint" />
            <q-btn type="submit" unelevated color="mint" no-caps label="Continue" class="full-width q-mt-lg" :loading="busy" :disable="!user || !password" />
            <q-btn v-if="supported" flat no-caps icon="key" label="Sign in with a passkey" class="full-width q-mt-sm" :loading="busyKey" @click="passkey" />
            <q-btn flat no-caps label="Forgot password?" class="full-width" @click="restart(true)" />
          </template>
          <template v-else>
            <p class="text-center">Code sent to {{ sentTo }}</p>
            <field v-model="code" label="Code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" dark color="mint" autofocus />
            <q-btn type="submit" unelevated color="mint" no-caps label="Sign in" class="full-width q-mt-lg" :loading="busy" :disable="code.trim().length !== 6" />
            <q-btn flat no-caps label="Back" class="full-width q-mt-sm" @click="pending = ''" />
          </template>
        </q-form>
      </q-page>
    </q-page-container>
  </q-layout>
</template>

<script setup>
import { onMounted, ref } from 'vue';
import { Notify } from 'quasar';
import { api, signedIn } from './api.js';
import Field from './Field.vue';
import { switchDark } from './dark.js';
import { signInWithPasskey, supported } from './passkeys.js';

const pages = [['/content', 'Content'], ['/posts', 'Posts'], ['/images', 'Images'], ['/messages', 'Messages'], ['/account', 'Account']];
const links = [['https://stats.ccb-technologies.co.ke/websites/832a273a-007e-4dbe-82bb-af6bedf2be38', 'Statistics'], ['/', 'View site']];
const menu = ref(false), user = ref(''), password = ref(''), code = ref(''), pending = ref(''), sentTo = ref(''), busyKey = ref(false), busy = ref(false), forgot = ref(false), again = ref(''), unread = ref(0), email = ref(false);

async function status() {
  const s = await api('GET', '/status').catch(() => null);
  if (s) { unread.value = s.unread; email.value = s.email; signedIn.value = true; localStorage.setItem('editor', '1'); } // the public pages then show a link to here
}
function restart(f) { forgot.value = f; pending.value = password.value = again.value = code.value = ''; }
async function signIn() {
  busy.value = true;
  try {
    if (forgot.value) {
      if (!pending.value) { password.value = ''; pending.value = (await api('POST', '/login/forgot', { user: user.value })).pending; busy.value = false; return; }
      await api('POST', '/login/reset', { pending: pending.value, code: code.value, password: password.value });
      restart(false);
      Notify.create({ type: 'positive', message: 'Password changed. Other devices are signed out.' });
    } else if (pending.value) await api('POST', '/login/code', { pending: pending.value, code: code.value });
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
async function signOut() { await api('POST', '/logout').catch(() => {}); localStorage.removeItem('editor'); signedIn.value = false; }
onMounted(status);
</script>

<style>
.wrap { max-width: 1240px; margin: 0 auto; }
.body textarea { font: 15px/1.6 ui-monospace, Menlo, monospace; height: 55vh !important; resize: vertical; }
.signin { width: 300px; color: #dbe4eb; }
.signin > img { display: block; margin: 0 auto 20px; }
.signin .field { margin-top: 14px; }
.signin input:-webkit-autofill { -webkit-text-fill-color: #fff; caret-color: #fff; transition: background-color 9999s; }
.side .q-list { padding-top: 12px; }
.side .q-item { color: #dbe4eb; font-size: 16px; }
.side .q-router-link--active { color: #8de6da; }
</style>
