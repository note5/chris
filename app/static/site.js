// Loaded before the page is drawn, so a saved choice of light or dark never flashes the other one.
// The editor uses the same saved choice (admin/src/dark.js). Without one, the page follows the computer.
const root = document.documentElement;
const use = dark => { root.dataset.theme = dark ? 'dark' : 'light'; };
try { const saved = localStorage.getItem('dark'); if (saved !== null) use(saved === '1'); } catch { /* storage is blocked */ }

document.addEventListener('click', e => {
  if (e.target.closest('.theme')) {
    const dark = root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
    use(!dark);
    try { localStorage.setItem('dark', dark ? '0' : '1'); } catch { /* lasts until the next page */ }
  }
  // The phone menu is the browser's own popover. It only needs help to close when a link goes to a part of the same page.
  if (e.target.closest('#menu:popover-open a')) document.getElementById('menu').hidePopover();
});
