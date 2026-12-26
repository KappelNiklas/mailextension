import { send } from './lib/gmail.js';
import { createPostmark, createStamp } from './lib/stamp.js';

const $ = (id) => document.getElementById(id);

$('franking').append(
  createPostmark({ place: 'MailExtension', date: new Date() }),
  createStamp({ name: 'M', email: 'mailextension' }),
);

$('redirect').value = chrome.identity.getRedirectURL();
$('copy').addEventListener('click', async () => {
  await navigator.clipboard.writeText($('redirect').value);
  $('copy').textContent = 'Kopiert';
  setTimeout(() => ($('copy').textContent = 'Kopieren'), 2000);
});

function showResult(text, isError) {
  $('result').textContent = text;
  $('result').classList.toggle('error', isError);
}

$('form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const clientId = $('client-id').value.trim();
  if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(clientId)) {
    showResult('Das ist keine Client-ID. Sie endet auf „.apps.googleusercontent.com“.', true);
    return;
  }
  const previous = (await chrome.storage.local.get('clientId')).clientId;
  if (previous && previous !== clientId) await send('signOut');
  await chrome.storage.local.set({ clientId });
  showResult('Gespeichert. Klicke jetzt auf das Symbol der Extension und melde dich an.', false);
});

$('client-id').value = (await chrome.storage.local.get('clientId')).clientId ?? '';
