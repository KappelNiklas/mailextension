// Die Anmeldung läuft im Service Worker, weil sich das Popup schließt, sobald
// das Google-Fenster den Fokus bekommt, und ein Login dort abbrechen würde.

import { CLIENT_ID } from './config.js';

const SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';

let pendingSilentLogin = null;

const getClientId = async () =>
  CLIENT_ID || (await chrome.storage.local.get('clientId')).clientId;

async function authorize({ interactive }) {
  const clientId = await getClientId();
  if (!clientId) throw new Error('not_configured');
  const { email } = await chrome.storage.local.get('email');

  const state = crypto.randomUUID();
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: chrome.identity.getRedirectURL(),
    response_type: 'token',
    scope: SCOPE,
    state,
    prompt: interactive ? 'select_account' : 'none',
    ...(email && !interactive ? { login_hint: email } : {}),
  });

  const redirect = new URL(await chrome.identity.launchWebAuthFlow({ url: url.href, interactive }));
  const result = new URLSearchParams(redirect.hash.slice(1) || redirect.search);

  if (result.get('error')) throw new Error(result.get('error'));
  if (result.get('state') !== state) throw new Error('Ungültige Antwort von Google.');
  const token = result.get('access_token');
  if (!token || !result.get('scope')?.split(' ').includes(SCOPE)) {
    throw new Error('Der Lesezugriff auf Gmail wurde nicht erteilt.');
  }

  await chrome.storage.session.set({
    token,
    expiresAt: Date.now() + Number(result.get('expires_in')) * 1000,
  });
}

async function getToken() {
  const { token, expiresAt } = await chrome.storage.session.get(['token', 'expiresAt']);
  if (token && expiresAt > Date.now() + 60_000) return token;

  if (!(await getClientId())) throw new Error('not_configured');
  const { signedIn } = await chrome.storage.local.get('signedIn');
  if (!signedIn) throw new Error('login_required');

  // Mehrere parallele Anfragen teilen sich eine stille Erneuerung.
  pendingSilentLogin ??= authorize({ interactive: false }).finally(() => {
    pendingSilentLogin = null;
  });
  try {
    await pendingSilentLogin;
  } catch {
    throw new Error('login_required');
  }
  return (await chrome.storage.session.get('token')).token;
}

async function signIn() {
  await authorize({ interactive: true });
  await chrome.storage.local.remove('email');
  await chrome.storage.local.set({ signedIn: true });
  // Popup nach dem Login wieder zeigen; scheitert, wenn es noch offen ist.
  chrome.action.openPopup?.().catch(() => {});
}

async function signOut() {
  const { token } = await chrome.storage.session.get('token');
  await chrome.storage.session.clear();
  await chrome.storage.local.remove(['signedIn', 'email']);
  if (token) {
    await fetch('https://oauth2.googleapis.com/revoke', {
      method: 'POST',
      body: new URLSearchParams({ token }),
    }).catch(() => {});
  }
}

async function dropToken(rejected) {
  const { token } = await chrome.storage.session.get('token');
  if (token === rejected) await chrome.storage.session.remove(['token', 'expiresAt']);
}

const handlers = {
  getToken,
  signIn,
  signOut,
  dropToken: ({ token }) => dropToken(token),
};

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  const handler = handlers[message?.type];
  if (!handler) return false;
  handler(message).then(
    (value) => sendResponse({ value }),
    (error) => sendResponse({ error: error.message }),
  );
  return true;
});
