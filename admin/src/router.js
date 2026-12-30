import { createRouter, createWebHistory } from 'vue-router';
import Posts from './Posts.vue';
import Content from './Content.vue';
import Images from './Images.vue';
import Messages from './Messages.vue';
import Account from './Account.vue';

// Everything on screen has an address: /admin/posts/12?view=preview, /admin/images?unused=1, /admin/messages?open=5
export const router = createRouter({
  history: createWebHistory('/admin/'),
  routes: [
    // The list and the open post are one component, so the post is a child without a view of its own
    { path: '/posts', component: Posts, meta: { title: 'Posts' }, children: [{ path: ':id(\\d+|new)', component: { render: () => null } }] },
    { path: '/content', component: Content, meta: { title: 'Content' }, children: [{ path: ':id(\\d+|new)', component: { render: () => null } }] },
    { path: '/images', component: Images, meta: { title: 'Images' } },
    { path: '/messages', component: Messages, meta: { title: 'Messages' } },
    { path: '/account', component: Account, meta: { title: 'Account' } },
    { path: '/passkeys', redirect: '/account' },
    { path: '/:rest(.*)*', redirect: '/posts' },
  ],
});
router.afterEach((to, _, stopped) => { if (!stopped) document.title = `${to.meta.title} - Site admin`; });
