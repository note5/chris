import { browserSupportsWebAuthn, startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { Notify } from 'quasar';
import { api } from './api.js';

export const supported = browserSupportsWebAuthn() && location.hostname !== '127.0.0.1'; // passkeys need a name, not a number
// null when the person closed the prompt
async function ask(f) {
  try { return await f(); } catch (e) {
    if (e.name === 'InvalidStateError') Notify.create('This device already has a passkey here.');
    else if (!['NotAllowedError', 'AbortError'].includes(e.name)) Notify.create({ type: 'negative', message: 'The passkey did not work on this device.', caption: `${e.name}: ${e.cause?.message || e.message}`, timeout: 15000 });
    return null;
  }
}
export async function signInWithPasskey() {
  const { id, options } = await api('POST', '/passkey/options');
  const response = await ask(() => startAuthentication({ optionsJSON: options }));
  if (!response) return false;
  await api('POST', '/passkey/login', { id, response });
  return true;
}
export async function addPasskey(name) {
  const { id, options } = await api('POST', '/passkeys/options');
  const response = await ask(() => startRegistration({ optionsJSON: options }));
  return response && api('POST', '/passkeys', { id, response, name });
}
