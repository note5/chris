// Loaded before the page is drawn, so a saved choice of light or dark never flashes the other one.
// The editor uses the same saved choice (admin/src/dark.js). Without one, the page follows the computer.
const root = document.documentElement;
let saved = {};
try { saved = { dark: localStorage.getItem('dark'), editor: localStorage.getItem('editor') }; } catch { /* storage is blocked */ }
const use = dark => { root.dataset.theme = dark ? 'dark' : 'light'; };
if (saved.dark) use(saved.dark === '1');

// The way to the editor shows only in a browser that has signed in to it (admin/src/App.vue)
if (saved.editor) document.addEventListener('DOMContentLoaded', () => document.getElementById('menu').insertAdjacentHTML('beforeend', '<a href="/admin">Admin</a>'));

// The opening of the home page. Step 1 plugs in without the capacitor and plays by itself, step 2 is with it.
function show(plug, step) {
  const told = plug.querySelector('.told'), button = plug.querySelector('button');
  if (step === 1) { plug.dataset.step = 0; void plug.offsetWidth; } // back to an empty plot, so it draws again
  plug.dataset.step = step;
  told.textContent = '';
  button.disabled = true;
  setTimeout(() => {
    told.textContent = step === 1 ? 'It hits 39 V. The chip is dead.' : 'It stops at 26 V. The chip lives.';
    button.textContent = step === 1 ? 'Add one capacitor' : 'Take it out again';
    button.disabled = false;
  }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1700);
}
document.addEventListener('DOMContentLoaded', () => {
  const plot = document.querySelector('.plot');
  if (plot) new IntersectionObserver(([seen], watch) => {
    if (seen.isIntersecting) { watch.disconnect(); setTimeout(show, 700, plot.closest('.plug'), 1); }
  }, { threshold: .5 }).observe(plot);
});

document.addEventListener('click', e => {
  if (e.target.closest('.theme')) {
    const dark = root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
    use(!dark);
    try { localStorage.setItem('dark', dark ? '0' : '1'); } catch { /* lasts until the next page */ }
  }
  const plug = e.target.closest('.plug button')?.closest('.plug');
  if (plug) show(plug, plug.dataset.step === '1' ? 2 : 1);
  // The phone menu is the browser's own popover. It only needs help to close when a link goes to a part of the same page.
  if (e.target.closest('#menu:popover-open a')) document.getElementById('menu').hidePopover();
});
