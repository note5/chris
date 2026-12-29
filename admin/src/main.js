import { createApp } from 'vue';
import { Quasar, Notify, Dialog } from 'quasar';
import '@quasar/extras/material-icons/material-icons.css';
import 'quasar/dist/quasar.css';
import App from './App.vue';

createApp(App).use(Quasar, {
  plugins: { Notify, Dialog },
  config: { brand: { primary: '#102c45', secondary: '#3fae9f', accent: '#ff6f52' }, notify: { position: 'top', timeout: 2500 } },
}).mount('#app');
