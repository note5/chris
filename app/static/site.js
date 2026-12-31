// Loaded before the page is drawn, so a saved choice of light or dark never flashes the other one.
// The editor uses the same saved choice (admin/src/dark.js). Without one, the page follows the computer.
const root = document.documentElement;
let saved = {};
try { saved = { dark: localStorage.getItem('dark'), editor: localStorage.getItem('editor') }; } catch { /* storage is blocked */ }
const use = dark => { root.dataset.theme = dark ? 'dark' : 'light'; };
if (saved.dark) use(saved.dark === '1');

// The way to the editor shows only in a browser that has signed in to it (admin/src/App.vue)
if (saved.editor) document.addEventListener('DOMContentLoaded', () => document.getElementById('menu').insertAdjacentHTML('beforeend', '<a href="/admin">Admin</a>'));

document.addEventListener('click', e => {
  if (e.target.closest('.theme')) {
    const dark = root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
    use(!dark);
    try { localStorage.setItem('dark', dark ? '0' : '1'); } catch { /* lasts until the next page */ }
  }
  // The opening of the home page: plug in, fit the capacitor and plug in again, start over
  const plug = e.target.closest('.plug button')?.closest('.plug');
  if (plug) {
    const step = (Number(plug.dataset.step) + 1) % 3, told = plug.querySelector('.told'), button = plug.querySelector('button');
    plug.dataset.step = step;
    told.textContent = '';
    button.disabled = step > 0;
    if (!step) button.textContent = 'Plug it in';
    else setTimeout(() => {
      told.textContent = step === 1 ? '39 V. The cable killed the chip.' : '26 V. One capacitor, and the chip lives.';
      button.textContent = step === 1 ? 'Add one capacitor' : 'Start over';
      button.disabled = false;
    }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1700);
  }
  // The phone menu is the browser's own popover. It only needs help to close when a link goes to a part of the same page.
  if (e.target.closest('#menu:popover-open a')) document.getElementById('menu').hidePopover();
});
