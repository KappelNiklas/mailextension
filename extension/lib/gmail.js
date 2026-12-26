const BASE = 'https://gmail.googleapis.com/gmail/v1/users/me/';
const PAGE_SIZE = 20;
const PARALLEL = 5;

/** Ruft eine Funktion im Service Worker auf. */
export async function send(type, data = {}) {
  const { value, error } = await chrome.runtime.sendMessage({ type, ...data });
  if (error) throw new Error(error);
  return value;
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function api(path, params = {}) {
  const url = new URL(path, BASE);
  for (const [key, value] of Object.entries(params)) {
    for (const item of [value].flat()) if (item) url.searchParams.append(key, item);
  }

  let renewed = false;
  for (let attempt = 0; ; attempt++) {
    const token = await send('getToken');
    let response;
    try {
      response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    } catch {
      throw new Error('Gmail ist nicht erreichbar. Prüfe deine Internetverbindung.');
    }
    if (response.ok) return response.json();

    if (response.status === 401) {
      await send('dropToken', { token });
      if (renewed) throw new Error('login_required');
      renewed = true;
      continue;
    }

    const { error } = await response.json().catch(() => ({}));
    const reason = error?.errors?.[0]?.reason ?? '';
    const temporary =
      response.status === 429 || response.status >= 500 || /rateLimitExceeded/i.test(reason);
    if (temporary && attempt < 3) {
      await wait(500 * 2 ** attempt + Math.random() * 250);
      continue;
    }
    if (reason === 'accessNotConfigured') {
      throw new Error('Die Gmail-API ist in deinem Google-Cloud-Projekt noch nicht aktiviert.');
    }
    throw new Error(error?.message ?? `Gmail hat mit Fehler ${response.status} geantwortet.`);
  }
}

async function mapParallel(items, fn) {
  const results = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index]);
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
  return results;
}

export const getProfile = () => api('profile');

export const getUnreadCount = async () => (await api('labels/INBOX')).messagesUnread ?? 0;

export async function listMessages({ labelIds, query, pageToken }) {
  const page = await api('messages', { labelIds, q: query, pageToken, maxResults: PAGE_SIZE });
  const messages = await mapParallel(page.messages ?? [], ({ id }) =>
    api(`messages/${id}`, {
      format: 'metadata',
      metadataHeaders: ['From', 'To', 'Subject'],
    }),
  );
  return { messages, nextPageToken: page.nextPageToken };
}

export const getMessage = (id) => api(`messages/${id}`, { format: 'full' });

/** Liefert den Inhalt eines MIME-Teils als base64url. */
export async function getPartData(messageId, part) {
  if (part.body?.data) return part.body.data;
  if (!part.body?.attachmentId) return '';
  return (await api(`messages/${messageId}/attachments/${part.body.attachmentId}`)).data ?? '';
}
