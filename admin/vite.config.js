import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { quasar, transformAssetUrls } from '@quasar/vite-plugin';

export default defineConfig({
  root: import.meta.dirname, base: '/admin/',
  plugins: [vue({ template: { transformAssetUrls } }), quasar()],
  build: { outDir: '../app/static/admin', emptyOutDir: true, chunkSizeWarningLimit: 900 },
});
