import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  decodeText,
  formatListDate,
  groupLabel,
  parseAddress,
  parseAddressList,
  splitParts,
} from '../extension/lib/message.js';

const part = (mimeType, extra = {}) => ({ mimeType, filename: '', headers: [], body: {}, ...extra });

test('multipart/alternative bevorzugt HTML', () => {
  const html = part('text/html');
  const { bodies } = splitParts(part('multipart/alternative', { parts: [part('text/plain'), html] }));
  assert.deepEqual(bodies, [html]);
});

test('multipart/alternative ohne HTML nimmt den Text', () => {
  const text = part('text/plain');
  const { bodies } = splitParts(part('multipart/alternative', { parts: [text, part('text/calendar')] }));
  assert.deepEqual(bodies, [text]);
});

test('Texte und Anhänge in verschachtelten Mails werden getrennt', () => {
  const html = part('text/html');
  const image = part('image/png', { headers: [{ name: 'Content-Id', value: '<logo>' }] });
  const footer = part('text/plain');
  const pdf = part('application/pdf', { filename: 'a.pdf' });
  const note = part('text/plain', { filename: 'notiz.txt' });
  const { bodies, files } = splitParts(
    part('multipart/mixed', {
      parts: [part('multipart/related', { parts: [html, image] }), footer, pdf, note],
    }),
  );
  assert.deepEqual(bodies, [html, footer]);
  assert.deepEqual(files, [image, pdf, note]);
});

test('Zeichensätze werden erkannt', () => {
  const latin = part('text/plain', {
    headers: [{ name: 'Content-Type', value: 'text/plain; charset="iso-8859-1"' }],
  });
  assert.equal(decodeText(latin, Buffer.from('Grüße', 'latin1').toString('base64url')), 'Grüße');
  assert.equal(decodeText(latin, Buffer.from('Grüße 👋').toString('base64url')), 'Grüße 👋');
});

test('Adressen', () => {
  assert.deepEqual(parseAddress('"Muster, Kim" <kim@example.com>'), {
    name: 'Muster, Kim',
    email: 'kim@example.com',
  });
  assert.deepEqual(parseAddress('<a@example.com>'), { name: 'a@example.com', email: 'a@example.com' });
  assert.deepEqual(
    parseAddressList('"Muster, Kim" <kim@example.com>, b@example.com').map((a) => a.name),
    ['Muster, Kim', 'b@example.com'],
  );
  assert.deepEqual(parseAddressList(''), []);
});

test('Überschrift und Datum in der Liste hängen vom Alter ab', () => {
  const now = new Date(2026, 5, 15, 1); // Montag, 1 Uhr nachts
  const cases = [
    [new Date(2026, 5, 15, 0, 5), 'Heute', /^00:05$/],
    [new Date(2026, 5, 14, 23, 50), 'Gestern', /^23:50$/],
    [new Date(2026, 5, 9, 12), 'Letzte 7 Tage', /^Dienstag$/],
    [new Date(2026, 5, 8, 12), 'Juni', /^8\. Juni/],
    [new Date(2025, 1, 3), 'Februar 2025', /^3\. Feb/],
  ];
  for (const [date, group, text] of cases) {
    assert.equal(groupLabel(date, now), group);
    assert.match(formatListDate(date, now), text);
  }
});
