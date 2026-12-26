// Auswerten von Gmail-Nachrichten. Ohne DOM, damit es sich mit Node testen lässt.

export function header(part, name) {
  const wanted = name.toLowerCase();
  return part?.headers?.find((h) => h.name.toLowerCase() === wanted)?.value ?? '';
}

export function toBase64(base64url) {
  const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
  return base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
}

export function toBytes(base64url) {
  return Uint8Array.from(atob(toBase64(base64url)), (c) => c.charCodeAt(0));
}

/** Gmail liefert meist UTF-8, auch wenn der Header etwas anderes behauptet. */
export function decodeText(part, base64url) {
  const bytes = toBytes(base64url);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    const charset = /charset\s*=\s*"?([^\s;"]+)/i.exec(header(part, 'Content-Type'))?.[1];
    try {
      return new TextDecoder(charset || 'windows-1252').decode(bytes);
    } catch {
      return new TextDecoder('windows-1252').decode(bytes);
    }
  }
}

export const contentId = (part) => header(part, 'Content-ID').trim().replace(/^<|>$/g, '');

const isHtml = (part) => part.mimeType.toLowerCase() === 'text/html';

/** Zerlegt den MIME-Baum in anzuzeigende Texte und angehängte Dateien. */
export function splitParts(payload) {
  const files = [];

  function walk(part) {
    const type = (part.mimeType ?? '').toLowerCase();
    if (type.startsWith('multipart/')) {
      const children = (part.parts ?? []).map(walk);
      if (type !== 'multipart/alternative') return children.flat();
      const filled = children.filter((bodies) => bodies.length);
      return filled.findLast((bodies) => bodies.some(isHtml)) ?? filled.at(-1) ?? [];
    }
    if ((type === 'text/html' || type === 'text/plain') && !part.filename) return [part];
    if (part.filename || contentId(part) || part.body?.attachmentId) files.push(part);
    return [];
  }

  return { bodies: payload ? walk(payload) : [], files };
}

export function parseAddress(value) {
  const match = /^\s*(.*?)\s*<([^<>]*)>\s*$/.exec(value);
  if (!match) return { name: value.trim(), email: value.trim() };
  const name = match[1].replace(/^"(.*)"$/, '$1').replace(/\\(.)/g, '$1');
  return { name: name || match[2], email: match[2] };
}

/** Trennt eine Adressliste an Kommas, die nicht in Anführungszeichen stehen. */
export function parseAddressList(value) {
  return (value.match(/(?:"(?:\\.|[^"\\])*"|[^,"]|")+/g) ?? [])
    .filter((entry) => entry.trim())
    .map(parseAddress);
}

/** Ganze Kalendertage zwischen zwei Zeitpunkten, unabhängig von Uhrzeit und Zeitumstellung. */
function daysAgo(date, now) {
  const day = (d) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000;
  return day(now) - day(date);
}

/** Überschrift, unter der eine Mail in der Liste steht. */
export function groupLabel(timestamp, now = new Date()) {
  const date = new Date(timestamp);
  const days = daysAgo(date, now);
  if (days <= 0) return 'Heute';
  if (days === 1) return 'Gestern';
  if (days < 7) return 'Letzte 7 Tage';
  const sameYear = date.getFullYear() === now.getFullYear();
  return date.toLocaleDateString('de-DE', { month: 'long', ...(sameYear ? {} : { year: 'numeric' }) });
}

/** Zeitangabe einer Zeile. Ergänzt, was die Überschrift noch offen lässt. */
export function formatListDate(timestamp, now = new Date()) {
  const date = new Date(timestamp);
  const days = daysAgo(date, now);
  if (days <= 1) return date.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  if (days < 7) return date.toLocaleDateString('de-DE', { weekday: 'long' });
  return date.toLocaleDateString('de-DE', { day: 'numeric', month: 'short' });
}

export function formatSize(bytes = 0) {
  if (bytes < 1024) return `${bytes} B`;
  const [value, unit] = bytes < 1024 ** 2 ? [bytes / 1024, 'KB'] : [bytes / 1024 ** 2, 'MB'];
  return `${value.toLocaleString('de-DE', { maximumFractionDigits: value < 10 ? 1 : 0 })} ${unit}`;
}
