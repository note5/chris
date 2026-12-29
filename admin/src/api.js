import { Notify } from 'quasar';
import { ref } from 'vue';

export const signedIn = ref(null); // null until the first answer

export async function api(method, path, body) {
  const form = body instanceof FormData;
  const r = await fetch('/api/admin' + path, {
    method, body: form ? body : body && JSON.stringify(body), headers: body && !form ? { 'Content-Type': 'application/json' } : {},
  }).catch(() => null);
  const data = await r?.json().catch(() => null);
  if (r?.ok) return data;
  if (r?.status === 401 && !/^\/(login|passkey\/)/.test(path)) signedIn.value = false;
  else Notify.create({ type: 'negative', message: data?.error ?? 'The server did not answer. Nothing was saved.' });
  throw new Error(data?.error ?? 'request failed');
}

export async function upload(file) {
  const f = new FormData();
  f.append('file', file);
  return (await api('POST', '/images', f)).url;
}
