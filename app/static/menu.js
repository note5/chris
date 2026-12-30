// The phone menu is the browser's own popover. It only needs help to close when a link goes to a part of the same page.
const menu = document.getElementById('menu');
menu.addEventListener('click', e => { if (e.target.closest('a') && menu.matches(':popover-open')) menu.hidePopover(); });
