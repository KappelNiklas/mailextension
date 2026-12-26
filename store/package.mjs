// Packt extension/ für den Chrome Web Store: node store/package.mjs
// Zum Weitergeben, mit Ordner und Anleitung: node store/package.mjs --download
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { crc32, deflateRawSync } from 'node:zlib';
import { CLIENT_ID } from '../extension/config.js';

const download = process.argv.includes('--download');
const source = new URL('../extension/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('manifest.json', source)));

// Der Store vergibt die ID selbst und lehnt neue Pakete mit „key“ ab. Lokal
// geladen sorgt „key“ dafür, dass die ID auf jedem Gerät gleich ist.
if (!download) delete manifest.key;
// Mit eingebauter Client-ID gibt es nichts einzurichten.
if (CLIENT_ID) delete manifest.options_page;

const names = readdirSync(source, { recursive: true })
  .map((name) => name.replaceAll('\\', '/'))
  .filter((name) => statSync(new URL(name, source)).isFile())
  .filter((name) => !(CLIENT_ID && name.startsWith('options.')))
  .sort();

const files = [];
const directory = [];
let offset = 0;

const entries = names.map((name) => [
  download ? `MailExtension/${name}` : name,
  name === 'manifest.json'
    ? Buffer.from(JSON.stringify(manifest, null, 2))
    : readFileSync(new URL(name, source)),
]);
if (download) entries.push(['ANLEITUNG.txt', readFileSync(new URL('ANLEITUNG.txt', import.meta.url))]);

for (const [name, data] of entries) {
  const packed = deflateRawSync(data, { level: 9 });

  // Felder, die im Dateikopf und im Verzeichnis gleich sind. 0x21 ist der 1.1.1980.
  const common = Buffer.alloc(26);
  common.writeUInt16LE(20, 0);
  common.writeUInt16LE(8, 4);
  common.writeUInt16LE(0x21, 8);
  common.writeUInt32LE(crc32(data), 10);
  common.writeUInt32LE(packed.length, 14);
  common.writeUInt32LE(data.length, 18);
  common.writeUInt16LE(Buffer.byteLength(name), 22);

  const entry = Buffer.alloc(14);
  entry.writeUInt32LE(offset, 10);
  directory.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), common, entry, Buffer.from(name));

  const file = Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), common, Buffer.from(name), packed]);
  files.push(file);
  offset += file.length;
}

const index = Buffer.concat(directory);
const end = Buffer.alloc(22);
end.write('PK\x05\x06', 'latin1');
end.writeUInt16LE(entries.length, 8);
end.writeUInt16LE(entries.length, 10);
end.writeUInt32LE(index.length, 12);
end.writeUInt32LE(offset, 16);

const target = `mailextension-${download ? 'download-' : ''}${manifest.version}.zip`;
writeFileSync(new URL(target, import.meta.url), Buffer.concat([...files, index, end]));
console.log(`store/${target}: ${entries.length} Dateien, ${Math.round((offset + index.length) / 1024)} KB`);
if (!CLIENT_ID && !download) {
  console.log('Ohne CLIENT_ID in extension/config.js. Zum Einreichen fehlt sie noch, für den ersten Entwurf reicht das Paket.');
}
