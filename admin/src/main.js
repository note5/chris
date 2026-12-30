import { createApp } from 'vue';
import { Quasar, Notify, Dialog, Dark } from 'quasar';
import '@quasar/extras/material-icons/material-icons.css';
import 'quasar/dist/quasar.css';
import './admin.css';
import App from './App.vue';
import { router } from './router.js';
import { startDark } from './dark.js';

const app = createApp(App).use(Quasar, {
  plugins: { Notify, Dialog, Dark },
  config: { brand: { primary: '#102c45', dark: '#14283a', 'dark-page': '#0d1d2b', secondary: '#3fae9f', accent: '#ff6f52' }, notify: { position: 'top', timeout: 2500 } },
}).use(router);
startDark();
app.mount('#app');
