<template>
  <div class="row items-center q-mb-md"><div class="text-h5 col">Content</div><q-btn color="primary" no-caps icon="add" label="New topic" to="/content/new" /></div>
  <div class="row q-gutter-sm q-mb-md">
    <q-btn v-for="[key, label] in views" :key="key" no-caps unelevated :color="show === key ? 'primary' : 'grey-3'" :text-color="show === key ? 'white' : 'primary'" :label="`${label} ${key ? flat(key).length : list.length}`" :aria-pressed="show === key" @click="router.push({ path: '/content', query: key ? { show: key } : {} })" />
  </div>

  <table v-if="!show" class="topics">
    <thead><tr><th>Topic</th><th v-for="(label, k) in kinds" :key="k">{{ label }}</th></tr></thead>
    <tbody>
      <tr v-for="t in list" :key="t.id ?? 'p' + t.post_id">
        <td><router-link :to="address(t)">{{ t.name }}</router-link><small v-if="t.area">{{ t.area }}</small></td>
        <td v-for="(label, k) in kinds" :key="k" :class="{ none: !t.pieces[k] }"><template v-if="t.pieces[k]"><b class="kind">{{ label }}</b>
          <q-badge :color="look(t.pieces[k])[1]" :text-color="t.pieces[k].status === 'review' ? 'dark' : undefined" :title="t.pieces[k].note">{{ look(t.pieces[k])[0] }}</q-badge><small v-if="t.pieces[k].at" :class="{ 'text-negative': past(t.pieces[k]) }">{{ day(t.pieces[k].at) }}</small></template></td>
      </tr>
    </tbody>
  </table>
  <q-list v-else bordered separator class="rounded-borders">
    <q-item v-for="{ t, k, p } in flat(show)" :key="k + t.name" :to="address(t)">
      <q-item-section><q-item-label>{{ t.name }}</q-item-label><q-item-label caption>{{ kinds[k] }}{{ p.at ? ', ' + day(p.at, true) : '' }}</q-item-label><q-item-label v-if="p.note" caption>{{ p.note }}</q-item-label></q-item-section>
      <q-item-section side><q-badge :color="look(p)[1]" :text-color="p.status === 'review' ? 'dark' : undefined">{{ look(p)[0] }}</q-badge></q-item-section>
    </q-item>
    <q-item v-if="!flat(show).length"><q-item-section>Nothing here.</q-item-section></q-item>
  </q-list>

  <q-dialog :model-value="!!topic" @update:model-value="close">
    <q-card v-if="topic" class="topic">
      <q-form @submit="save">
        <div class="row q-col-gutter-md">
          <field v-model="topic.name" class="col-12 col-sm-8" label="Topic" maxlength="200" />
          <field v-model="topic.area" class="col-12 col-sm-4" label="Area" maxlength="60" />
        </div>
        <fieldset v-for="(label, k) in kinds" :key="k">
          <legend>{{ label }} <a v-if="topic.pieces[k].url" :href="topic.pieces[k].url" target="_blank" rel="noopener">Open</a></legend>
          <div class="row q-col-gutter-sm">
            <div class="col-6 col-sm-3 field"><label :for="'s' + k">State</label>
              <q-select v-model="topic.pieces[k].status" :for="'s' + k" dense outlined emit-value map-options :options="options" :disable="k === 'blog' && !!topic.post_id && ['live', 'scheduled'].includes(topic.pieces[k].status)" /></div>
            <template v-if="topic.pieces[k].status">
            <field v-model="topic.pieces[k].when" class="col-6 col-sm-4" type="datetime-local" label="Date (your time)" :disable="k === 'blog' && !!topic.post_id && ['live', 'scheduled'].includes(topic.pieces[k].status)" />
            <field v-if="k !== 'blog'" v-model="topic.pieces[k].url" class="col-12 col-sm-5" label="Link" />
            <field v-model="topic.pieces[k].note" class="col-12" label="Note" maxlength="300" /></template>
          </div>
        </fieldset>
        <div class="row q-gutter-sm q-mt-sm"><q-btn v-if="topic.id" flat no-caps color="negative" label="Delete" @click="remove" /><q-space />
          <q-btn flat no-caps label="Cancel" @click="close" /><q-btn type="submit" color="primary" no-caps label="Save" :loading="busy" :disable="!topic.name.trim()" /></div>
      </q-form>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Dialog } from 'quasar';
import { api } from './api.js';
import Field from './Field.vue';

const route = useRoute(), router = useRouter();
const all = ref(null), kinds = ref({}), states = ref({}), topic = ref(null), busy = ref(false);
const views = [['', 'Everything'], ['review', 'Needs your OK'], ['next', 'Coming up'], ['make', 'Not finished'], ['live', 'Live']];
const show = computed(() => views.some(([k]) => k === route.query.show) ? route.query.show : '');
const colors = { review: 'warning', scheduled: 'primary', live: 'secondary' };
const options = computed(() => [{ label: 'Not planned', value: '' }, ...Object.entries(states.value).map(([value, label]) => ({ value, label }))]);

const look = p => p.late ? ['Did it go out?', 'negative'] : [states.value[p.status], colors[p.status] ?? 'grey-6'];
const day = (iso, time) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', ...time && { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' } });
const past = p => !['live', 'private'].includes(p.status) && new Date(p.at) < new Date(); // a date that was missed
const local = iso => iso ? new Date(new Date(iso) - new Date(iso).getTimezoneOffset() * 6e4).toISOString().slice(0, 16) : '';
const address = t => ({ path: `/content/${t.id ?? 'new'}`, query: { ...show.value && { show: show.value }, ...!t.id && { post: t.post_id } } });

// What still has a date to come goes first, then what has no date, then what is done
const next = t => Object.values(t.pieces).filter(p => p.at && p.status !== 'live' && p.status !== 'private').map(p => p.at).sort()[0];
const done = t => Object.values(t.pieces).every(p => p.status === 'live');
const list = computed(() => [...all.value ?? []].sort((a, b) => done(a) - done(b) || (next(a) ?? '9').localeCompare(next(b) ?? '9')));
const tests = { review: p => p.status === 'review', next: p => p.status === 'scheduled', make: p => ['idea', 'written', 'draft'].includes(p.status), live: p => p.status === 'live' };
const flat = key => list.value.flatMap(t => Object.entries(t.pieces).filter(([, p]) => tests[key](p)).map(([k, p]) => ({ t, k, p })))
  .sort((a, b) => (a.p.at ?? '9').localeCompare(b.p.at ?? '9') * (key === 'live' ? -1 : 1));

async function load() { const r = await api('GET', '/topics'); kinds.value = r.kinds; states.value = r.states; all.value = r.topics; }
const close = () => router.push({ path: '/content', query: show.value ? { show: show.value } : {} });
// The address decides which topic is open
watch([() => route.params.id, () => route.query.post, all], ([id, post]) => {
  if (!id || !all.value) { topic.value = null; return; }
  const t = all.value.find(t => id === 'new' ? post && !t.id && String(t.post_id) === post : String(t.id) === id) ?? (id === 'new' ? { name: '', area: '', pieces: {} } : null);
  if (!t) return close();
  topic.value = { ...t, pieces: Object.fromEntries(Object.keys(kinds.value).map(k => [k, { status: '', url: '', note: '', ...t.pieces[k], when: local(t.pieces[k]?.at) }])) };
});
async function save() {
  busy.value = true;
  try {
    const { id, pieces, ...t } = topic.value;
    await api(id ? 'PUT' : 'POST', '/topics' + (id ? `/${id}` : ''), { ...t, pieces: Object.fromEntries(Object.entries(pieces).map(([k, { when, ...p }]) => [k, { ...p, at: when ? new Date(when).toISOString() : null }])) });
    await close(); await load();
  } catch { /* shown by api() */ }
  busy.value = false;
}
const remove = () => Dialog.create({ message: `Take "${topic.value.name}" off this list? Its blog post and videos stay.`, ok: { label: 'Delete', noCaps: true, color: 'negative' }, cancel: { label: 'Cancel', noCaps: true, flat: true } })
  .onOk(async () => { await api('DELETE', `/topics/${topic.value.id}`); await close(); await load(); });
onMounted(load);
</script>

<style>
.topics { width: 100%; border-collapse: collapse; }
.topics :is(th, td) { padding: 10px 12px 10px 0; text-align: left; vertical-align: top; border-bottom: 1px solid #8884; }
.topics th { font-weight: 600; white-space: nowrap; }
.topics a { color: inherit; font-weight: 600; text-decoration: none; }
.topics a:hover { text-decoration: underline; }
.topics small { display: block; margin-top: 3px; opacity: .75; font-size: 12.5px; white-space: nowrap; }
.topics .kind { display: none; }
.topic { width: 760px; max-width: 94vw !important; padding: 20px; }
.topic fieldset { margin: 16px 0 0; padding: 12px 0 0; border: 0; border-top: 1px solid #8884; }
.topic legend { padding: 0 10px 0 0; font-weight: 600; }
.topic legend a { margin-left: 8px; color: inherit; font-weight: 400; }
@media (max-width: 760px) {
  .topics thead, .topics .none { display: none; }
  .topics tr { display: block; padding: 12px 0; border-bottom: 1px solid #8884; }
  .topics td { display: flex; align-items: center; gap: 8px; padding: 3px 0; border: 0; }
  .topics td:first-child { display: block; }
  .topics small { margin: 0; }
  .topics .kind { display: block; width: 84px; font-weight: 400; }
}
</style>
