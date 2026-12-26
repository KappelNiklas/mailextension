// Zeichnet für jeden Absender eine eigene Briefmarke und dazu den Poststempel.
// Farbe und Motiv ergeben sich aus der Adresse, bleiben also immer gleich.

const NS = 'http://www.w3.org/2000/svg';

// Grund, Motiv, Schrift. Kein Rot, das steht in der Liste für „ungelesen“.
const COLORS = [
  ['#2446c8', '#4b6bea', '#ffffff'],
  ['#b83a7c', '#d0609b', '#ffffff'],
  ['#1b7358', '#339677', '#ffffff'],
  ['#f0b429', '#f8cd66', '#2f2000'],
  ['#74398a', '#9758ae', '#ffffff'],
  ['#12718a', '#3596b0', '#ffffff'],
  ['#ee7b3a', '#f69c68', '#331300'],
  ['#7cc4ea', '#a5d9f4', '#062a40'],
  ['#a9bf3f', '#c4d66c', '#212a00'],
];

const MOTIFS = [
  '<circle cx="25" cy="9" r="6"/><path d="M0 29q9-10 18-3t15-5v16H0z"/>',
  '<g fill="none" stroke-width="3"><path d="M-2 8q5-5 10 0t10 0 10 0 10 0"/><path d="M-2 19q5-5 10 0t10 0 10 0 10 0"/><path d="M-2 30q5-5 10 0t10 0 10 0 10 0"/></g>',
  '<g fill="none" stroke-width="3.5"><circle cx="33" cy="37" r="9"/><circle cx="33" cy="37" r="18"/><circle cx="33" cy="37" r="27"/><circle cx="33" cy="37" r="36"/></g>',
  '<path d="M0 37 33 28v9zM0 37 33 10v9zM0 37 26 0h7v1zM0 37 8 0h9zM0 37V0"/>',
  '<path d="M-4 14 14-4h8L-4 22zM-4 32 32-4h8L-4 40zM8 38 38 8v8L16 38z"/>',
  '<path d="M0 37 12 15l7 11 6-8 8 12v7z"/><circle cx="7" cy="8" r="3.5"/>',
];

const PAPER = (() => {
  const [width, height, step, r] = [40, 44, 4, 1.25];
  let path = 'M0 0';
  for (let x = step / 2; x < width; x += step) path += `H${x - r}a${r} ${r} 0 0 0 ${2 * r} 0`;
  path += `H${width}`;
  for (let y = step / 2; y < height; y += step) path += `V${y - r}a${r} ${r} 0 0 0 0 ${2 * r}`;
  path += `V${height}`;
  for (let x = width - step / 2; x > 0; x -= step) path += `H${x + r}a${r} ${r} 0 0 0 ${-2 * r} 0`;
  path += 'H0';
  for (let y = height - step / 2; y > 0; y -= step) path += `V${y + r}a${r} ${r} 0 0 0 0 ${-2 * r}`;
  return `${path}z`;
})();

function hash(text) {
  let value = 2166136261;
  for (const char of text) value = Math.imul(value ^ char.codePointAt(0), 16777619);
  // Ohne dieses Nachmischen bekämen ähnliche Adressen ähnliche Marken.
  value = Math.imul(value ^ (value >>> 16), 0x85ebca6b);
  value = Math.imul(value ^ (value >>> 13), 0xc2b2ae35);
  return (value ^ (value >>> 16)) >>> 0;
}

export function initials(name) {
  const words = name.match(/[\p{L}\p{N}]+/gu) ?? [];
  const letters = name.includes('@') ? words.slice(0, 1) : words.slice(0, 2);
  return letters.map((word) => [...word][0].toUpperCase()).join('') || '?';
}

function createSvg(viewBox, className, markup) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', viewBox);
  svg.setAttribute('class', className);
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = markup;
  return svg;
}

/** Namen kommen aus fremden Mails und landen deshalb nur über textContent im SVG. */
export function createStamp({ name, email }) {
  const seed = hash(email.toLowerCase());
  const [ground, motif, ink] = COLORS[seed % COLORS.length];
  const shape = MOTIFS[Math.floor(seed / COLORS.length) % MOTIFS.length];
  const svg = createSvg(
    '0 0 40 44',
    'stamp',
    `<path d="${PAPER}" fill="#fffdf8"/>
    <svg x="3.5" y="3.5" width="33" height="37" viewBox="0 0 33 37">
      <rect width="33" height="37" fill="${ground}"/>
      <g fill="${motif}" stroke="${motif}" stroke-width="0">${shape}</g>
      <text x="16.5" y="25" text-anchor="middle" font-size="18" fill="${ink}"></text>
    </svg>`,
  );
  svg.querySelector('text').textContent = initials(name);
  return svg;
}

let postmarks = 0;

/** @param {{ place: string, date: Date }} options */
export function createPostmark({ place, date }) {
  const id = `postmark-${postmarks++}`;
  const svg = createSvg(
    '0 0 124 64',
    'postmark',
    `<path id="${id}" d="M17.2 49.6A23 23 0 1 1 46.8 49.6" fill="none"/>
    <g fill="none" stroke="currentColor">
      <circle cx="32" cy="32" r="30.5" stroke-width="1.6"/>
      <circle cx="32" cy="32" r="19.5"/>
      <g stroke-width="1.6" stroke-linecap="round">
        ${[16, 26.5, 37, 47.5].map((y) => `<path d="M65 ${y}q5-6 10 0t10 0 10 0"/>`).join('')}
      </g>
    </g>
    <g fill="currentColor" text-anchor="middle">
      <text font-size="7.5" letter-spacing=".5"><textPath href="#${id}" startOffset="50%"></textPath></text>
      <text class="postmark-day" x="32" y="33" font-size="11"></text>
      <text class="postmark-time" x="32" y="42.5" font-size="8.5"></text>
    </g>`,
  );
  // Von langen Domains zählt das Ende: Dort steht, wem sie gehören.
  svg.querySelector('textPath').textContent = place.toUpperCase().slice(-24);
  svg.querySelector('.postmark-day').textContent = date.toLocaleDateString('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
  });
  svg.querySelector('.postmark-time').textContent = date.toLocaleTimeString('de-DE', {
    hour: '2-digit',
    minute: '2-digit',
  });
  return svg;
}
