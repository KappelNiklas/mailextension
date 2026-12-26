import { CLIENT_ID } from './config.js';
import {
  getMessage,
  getPartData,
  getProfile,
  getUnreadCount,
  listMessages,
  send,
} from './lib/gmail.js';
import {
  contentId,
  decodeText,
  formatListDate,
  formatSize,
  groupLabel,
  header,
  parseAddress,
  parseAddressList,
  splitParts,
  toBase64,
  toBytes,
} from './lib/message.js';
import { buildDocument, findInlineIds, renderBodies } from './lib/render.js';
import { createPostmark, createStamp } from './lib/stamp.js';

const FOLDERS = [
  { name: 'Eingang', labelIds: ['INBOX'], search: 'Im Eingang suchen', empty: 'Keine Post im Eingang.' },
  { name: 'Ungelesen', labelIds: ['INBOX', 'UNREAD'], search: 'In Ungelesenen suchen', empty: 'Alles gelesen.' },
  { name: 'Markiert', labelIds: ['STARRED'], search: 'In Markierten suchen', empty: 'Nichts markiert.' },
  { name: 'Gesendet', labelIds: ['SENT'], search: 'In Gesendeten suchen', empty: 'Noch nichts gesendet.', sent: true },
  { name: 'Alle', labelIds: [], search: 'In allen Mails suchen', empty: 'Keine Mails.' },
];

const $ = (id) => document.getElementById(id);

function create(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}

// Zähler, mit denen veraltete Antworten verworfen werden.
let listRequest = 0;
let messageRequest = 0;
let folder = FOLDERS[0];
let nextPageToken;
let openRow = null;
let email = '';

const gmailUrl = (hash) =>
  `https://mail.google.com/mail/?authuser=${encodeURIComponent(email)}#${hash}`;

// ---------- Bewegung ----------

let running = 0;

/** Solange etwas lädt, läuft der Luftpost-Streifen. */
async function whileBusy(work) {
  document.body.classList.toggle('busy', ++running > 0);
  try {
    return await work();
  } finally {
    document.body.classList.toggle('busy', --running > 0);
  }
}

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

/**
 * Wechselt zwischen Liste und Mail und lässt die Briefmarke mitwandern.
 * Löst sich auf, sobald `update` ausgeführt wurde.
 */
async function moveStamp(from, update, to) {
  if (!document.startViewTransition || reducedMotion.matches || document.hidden) {
    update();
    return;
  }
  const name = (element, value) => {
    if (element) element.style.viewTransitionName = value;
  };
  name(from(), 'stamp');
  const transition = document.startViewTransition(() => {
    name(from(), '');
    update();
    name(to(), 'stamp');
  });
  transition.ready.catch(() => {}); // Übersprungene Animationen sind kein Fehler.
  transition.finished.finally(() => name(to(), ''));
  await transition.updateCallbackDone;
}

// ---------- Anmeldung ----------

$('notice-franking').append(
  createPostmark({ place: 'MailExtension', date: new Date() }),
  createStamp({ name: 'M', email: 'mailextension' }),
);

function showNotice({ title, text, action, onAction, error }) {
  $('mail').hidden = true;
  $('notice').hidden = false;
  $('notice-title').textContent = title;
  $('notice-text').textContent = text;
  $('notice-error').textContent = error ?? '';
  $('notice-error').hidden = !error;
  $('notice-action').textContent = action;
  $('notice-action').disabled = false;
  $('notice-action').onclick = onAction;
}

function showSetup() {
  showNotice({
    title: 'Noch nicht eingerichtet',
    text: 'Einmalig brauchst du eine Google-Client-ID. Die Anleitung führt dich durch die Schritte.',
    action: 'Einrichtung öffnen',
    onAction: () => chrome.runtime.openOptionsPage(),
  });
  $('notice-settings').hidden = true;
}

const LOGIN_ERRORS = {
  access_denied: 'Der Zugriff wurde abgelehnt.',
  'The user did not approve access.': 'Das Anmeldefenster wurde geschlossen.',
  'Authorization page could not be loaded.': 'Die Anmeldeseite konnte nicht geladen werden.',
};

function showLogin(error) {
  showNotice({
    title: 'Bei Gmail anmelden',
    text: 'Deine Mails werden nur gelesen, nie verändert, gesendet oder gelöscht.',
    action: 'Mit Google anmelden',
    error,
    onAction: async () => {
      $('notice-action').disabled = true;
      try {
        await send('signIn');
        await start();
      } catch (e) {
        showLogin(LOGIN_ERRORS[e.message] ?? e.message);
      }
    },
  });
  $('notice-settings').hidden = Boolean(CLIENT_ID);
}

/** Zeigt bei fehlender Anmeldung den passenden Hinweis. Sonst: false. */
function handleAuthError(error) {
  if (error.message === 'not_configured') showSetup();
  else if (error.message === 'login_required') showLogin();
  else return false;
  return true;
}

// ---------- Liste ----------

/** Gmail liefert Textauszüge mit HTML-Entities. */
const decodeEntities = (text) =>
  new DOMParser().parseFromString(text.replace(/</g, '&lt;'), 'text/html').body.textContent;

const UNKNOWN = { name: '(Unbekannt)', email: '' };

function createRow(message) {
  const has = (label) => Boolean(message.labelIds?.includes(label));
  const people = folder.sent
    ? parseAddressList(header(message.payload, 'To'))
    : [parseAddress(header(message.payload, 'From'))];
  const names = people.map((person) => person.name).filter(Boolean).join(', ') || UNKNOWN.name;
  const person = people[0]?.name ? people[0] : UNKNOWN;

  const button = create('button', has('UNREAD') ? 'row unread' : 'row');
  const top = create('span', 'row-top');
  if (has('UNREAD')) top.append(create('span', 'visually-hidden', 'Ungelesen.'));
  top.append(create('span', 'who', folder.sent ? `An ${names}` : names));
  if (has('STARRED')) {
    const star = create('span', 'star', '★');
    star.role = 'img';
    star.ariaLabel = 'Markiert';
    top.append(star);
  }
  top.append(create('time', 'when', formatListDate(Number(message.internalDate))));
  const text = create('span', 'row-text');
  text.append(
    top,
    create('span', 'subject', header(message.payload, 'Subject') || '(Kein Betreff)'),
    create('span', 'snippet', decodeEntities(message.snippet ?? '')),
  );
  button.append(createStamp(person), text);
  button.addEventListener('click', () => openMessage(message, person, button));

  const item = create('li');
  item.append(button);
  return item;
}

function appendMessages(messages) {
  let label = [...$('list').querySelectorAll('.group')].at(-1)?.textContent;
  for (const message of messages) {
    const next = groupLabel(Number(message.internalDate));
    if (next !== label) {
      label = next;
      const group = create('li', 'group');
      group.append(create('h2', '', label));
      $('list').append(group);
    }
    $('list').append(createRow(message));
  }
}

function createPlaceholders() {
  return Array.from({ length: 6 }, () => {
    const item = create('li', 'ghost');
    item.ariaHidden = 'true';
    const text = create('span', 'row-text');
    text.append(create('i'), create('i'), create('i'));
    item.append(create('span', 'ghost-stamp'), text);
    return item;
  });
}

async function loadList({ append = false } = {}) {
  const request = ++listRequest;
  const query = $('query').value.trim();

  $('query').placeholder = folder.search;
  $('query').ariaLabel = folder.search;
  $('list-status').textContent = '';
  if (append) {
    $('more').disabled = true;
    $('more').textContent = 'Lädt …';
  } else {
    $('more').hidden = true;
    $('list').replaceChildren(...createPlaceholders());
    $('list-scroll').scrollTop = 0;
    openRow = null;
    nextPageToken = undefined;
    loadUnreadCount();
  }

  try {
    const page = await whileBusy(() =>
      listMessages({ labelIds: folder.labelIds, query, pageToken: nextPageToken }),
    );
    if (request !== listRequest) return;
    nextPageToken = page.nextPageToken;
    if (!append) $('list').replaceChildren();
    appendMessages(page.messages);
    $('more').hidden = !nextPageToken;
    if (!$('list').children.length) {
      $('list-status').textContent = query ? `Keine Treffer für „${query}“.` : folder.empty;
    }
  } catch (error) {
    if (request !== listRequest) return;
    if (!append) $('list').replaceChildren();
    if (!handleAuthError(error)) $('list-status').textContent = error.message;
  } finally {
    if (request === listRequest) {
      $('more').disabled = false;
      $('more').textContent = 'Ältere Mails laden';
    }
  }
}

/** Die Zahl am Reiter ist nur Beiwerk. Fehler zeigt bereits die Liste. */
async function loadUnreadCount() {
  const count = await getUnreadCount().catch(() => 0);
  $('unread-count').textContent = count > 99 ? '99+' : count || '';
}

function selectFolder(next) {
  folder = next;
  for (const button of $('folders').children) {
    button.ariaCurrent = button.dataset.folder === folder.name ? 'true' : null;
  }
}

// ---------- Nachricht ----------

function setBodyStatus(...content) {
  const status = create('div', 'letter-status');
  status.append(...content);
  $('body').className = 'letter';
  $('body').replaceChildren(status);
}

/**
 * Zeigt HTML in einem neuen iframe. Einen vorhandenen wiederzuverwenden geht
 * nicht: Wurde er einmal unsichtbar geladen, stellt Chromium ihn nie mehr dar.
 */
function setBody({ content, isPlain }, { allowRemote }) {
  const frame = document.createElement('iframe');
  frame.title = 'Nachrichtentext';
  frame.setAttribute('sandbox', 'allow-popups allow-popups-to-escape-sandbox');
  frame.srcdoc = buildDocument(content || '(Kein Text)', { allowRemote, isPlain });
  $('body').className = isPlain ? 'letter' : 'letter white';
  $('body').replaceChildren(frame);
}

/** Alles, was schon aus der Liste bekannt ist, steht sofort da. */
function showCover(message, person) {
  const from = parseAddress(header(message.payload, 'From'));
  const recipients = parseAddressList(header(message.payload, 'To'))
    .map((address) => address.name)
    .join(', ');
  const date = new Date(Number(message.internalDate));

  $('from-name').textContent = from.name || UNKNOWN.name;
  $('from-email').textContent = from.email !== from.name ? from.email : '';
  $('from-email').title = from.email;
  $('recipients').textContent = recipients && `an ${recipients}`;
  $('recipients').title = recipients;
  $('franking').replaceChildren(
    createPostmark({ place: from.email.split('@').at(-1), date }),
    createStamp(person),
  );
  $('subject').textContent = header(message.payload, 'Subject') || '(Kein Betreff)';
  $('date').dateTime = date.toISOString();
  $('date').textContent = date.toLocaleString('de-DE', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  $('open-gmail').href = gmailUrl(`all/${message.id}`);
  $('open-gmail-label').textContent = message.labelIds?.includes('SENT')
    ? 'In Gmail öffnen'
    : 'In Gmail antworten';
  $('images-bar').hidden = true;
  $('attachments').hidden = true;
  setBodyStatus(...Array.from({ length: 5 }, () => create('i')));
}

async function loadBody(id) {
  const message = await getMessage(id);
  const { bodies, files } = splitParts(message.payload);
  const texts = await Promise.all(
    bodies.map(async (part) => ({
      type: part.mimeType.toLowerCase() === 'text/html' ? 'html' : 'text',
      content: decodeText(part, await getPartData(id, part)),
    })),
  );

  const usedIds = texts.flatMap((body) => (body.type === 'html' ? findInlineIds(body.content) : []));
  const isInline = (part) =>
    usedIds.includes(contentId(part)) && /^image\/[\w.+-]+$/i.test(part.mimeType);
  const inlineImages = new Map(
    await Promise.all(
      files.filter(isInline).map(async (part) => [
        contentId(part),
        `data:${part.mimeType};base64,${toBase64(await getPartData(id, part))}`,
      ]),
    ),
  );
  return {
    letter: renderBodies(texts, inlineImages),
    attachments: files.filter((part) => !isInline(part)),
  };
}

async function openMessage(message, person, row) {
  const request = ++messageRequest;
  openRow = row;
  const shown = moveStamp(
    () => row.querySelector('.stamp'),
    () => {
      showCover(message, person);
      $('mail').classList.add('reading');
      $('subject').focus();
    },
    () => $('franking').querySelector('.stamp'),
  );

  try {
    const [{ letter, attachments }] = await whileBusy(() =>
      Promise.all([loadBody(message.id), shown]),
    );
    if (request !== messageRequest) return;
    setBody(letter, { allowRemote: false });
    $('images-bar').hidden = !letter.hasRemoteContent;
    $('show-images').onclick = () => {
      setBody(letter, { allowRemote: true });
      $('images-bar').hidden = true;
    };
    $('attachments').hidden = !attachments.length;
    $('attachments').replaceChildren(...attachments.map((part) => createAttachment(message.id, part)));
  } catch (error) {
    await shown;
    if (request !== messageRequest || handleAuthError(error)) return;
    setBodyStatus(error.message);
  }
}

function createAttachment(messageId, part) {
  const name = part.filename || 'Anhang';
  const size = formatSize(part.body?.size);
  const button = create('button');
  const detail = create('span', 'file-size', size);
  const text = create('span', 'file-text');
  text.append(create('span', 'file-name', name), detail);
  button.append(create('span', 'file-type', /\.(\w{1,4})$/.exec(name)?.[1].toUpperCase() ?? '•'), text);
  button.title = `${name} herunterladen`;
  button.addEventListener('click', async () => {
    button.disabled = true;
    detail.textContent = 'Lädt …';
    try {
      const bytes = toBytes(await whileBusy(() => getPartData(messageId, part)));
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      detail.textContent = size;
    } catch (error) {
      if (handleAuthError(error)) return;
      detail.textContent = 'Fehlgeschlagen, nochmal versuchen';
    } finally {
      button.disabled = false;
    }
  });
  const item = create('li');
  item.append(button);
  return item;
}

function closeMessage() {
  messageRequest++;
  $('mail').classList.remove('reading');
  $('body').replaceChildren();
}

function goBack() {
  const row = openRow;
  moveStamp(
    () => $('franking').querySelector('.stamp'),
    () => {
      closeMessage();
      row?.focus({ preventScroll: true });
    },
    () => row?.querySelector('.stamp'),
  );
}

// ---------- Start ----------

async function start() {
  try {
    await send('getToken');
  } catch (error) {
    if (!handleAuthError(error)) showLogin(error.message);
    return;
  }
  $('notice').hidden = true;
  $('mail').hidden = false;
  closeMessage();
  loadList();

  ({ email = '' } = await chrome.storage.local.get('email'));
  if (!email) {
    // Schlägt das fehl, zeigt bereits die Liste den Fehler an.
    email = (await getProfile().catch(() => null))?.emailAddress ?? '';
    if (email) await chrome.storage.local.set({ email });
  }
  $('email').textContent = email;
  if (email) $('compose').href = gmailUrl('inbox?compose=new');
}

for (const entry of FOLDERS) {
  const button = create('button', '', entry.name);
  button.dataset.folder = entry.name;
  if (entry.name === 'Ungelesen') {
    const count = create('span', 'count');
    count.id = 'unread-count';
    button.append(count);
  }
  button.addEventListener('click', () => {
    selectFolder(entry);
    loadList();
  });
  $('folders').append(button);
}
selectFolder(FOLDERS[0]);

$('search').addEventListener('submit', (event) => {
  event.preventDefault();
  loadList();
});
// „search“ feuert auch beim Leeren über das X im Suchfeld, „submit“ nicht.
$('query').addEventListener('search', () => {
  if (!$('query').value) loadList();
});
$('refresh').addEventListener('click', () => loadList());
$('more').addEventListener('click', () => loadList({ append: true }));
$('back').addEventListener('click', goBack);
$('notice-settings').addEventListener('click', () => chrome.runtime.openOptionsPage());
$('sign-out').addEventListener('click', async () => {
  listRequest++;
  $('account-menu').hidePopover();
  await send('signOut');
  $('list').replaceChildren();
  $('email').textContent = '';
  $('query').value = '';
  selectFolder(FOLDERS[0]);
  showLogin();
});

// Beim Herunterscrollen schrumpft „Schreiben“ auf das Symbol und gibt den Blick frei.
let lastScroll = 0;
$('list-scroll').addEventListener(
  'scroll',
  () => {
    const { scrollTop } = $('list-scroll');
    if (Math.abs(scrollTop - lastScroll) < 6) return;
    $('compose').classList.toggle('compact', scrollTop > lastScroll && scrollTop > 20);
    lastScroll = scrollTop;
  },
  { passive: true },
);

start();
