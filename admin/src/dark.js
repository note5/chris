import { Dark } from 'quasar';

// Follows the computer until the button is used, then remembers the choice in this browser, for the public pages too (app/static/site.js)
export const startDark = () => { const v = localStorage.getItem('dark'); Dark.set(v === null ? 'auto' : v === '1'); };
export const switchDark = () => { Dark.toggle(); localStorage.setItem('dark', Dark.isActive ? '1' : '0'); };
