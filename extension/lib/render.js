// Baut das Dokument für den Mail-iframe. Mails sind fremdes HTML: Der iframe
// ist sandboxed (keine Skripte, kein Zugriff auf die Extension), und die CSP
// unten verhindert jedes Nachladen, solange Bilder nicht erlaubt wurden.

const REMOTE_CONTENT =
  /(?:src|srcset|background|poster)\s*=\s*["']?\s*(?:https?:)?\/\/|url\(\s*(?:["']|&quot;)?\s*(?:https?:)?\/\//i;

const POPUP_WIDTH = 340;

const escapeHtml = (text) =>
  text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function textToHtml(text) {
  const html = text
    .split(/(https?:\/\/[^\s<>"]*[^\s<>".,;:!?)\]}'])/)
    .map((piece, index) => {
      const escaped = escapeHtml(piece);
      return index % 2 ? `<a href="${escaped}" rel="noopener noreferrer">${escaped}</a>` : escaped;
    })
    .join('');
  return `<div class="plain-text">${html}</div>`;
}

function cidOf(image) {
  const src = image.getAttribute('src').trim();
  if (!/^cid:/i.test(src)) return null;
  try {
    return decodeURIComponent(src.slice(4));
  } catch {
    return src.slice(4);
  }
}

function cleanHtml(source, inlineImages) {
  const doc = new DOMParser().parseFromString(source, 'text/html');
  doc
    .querySelectorAll('script, noscript, link, meta, base, title, iframe, frame, object, embed')
    .forEach((element) => element.remove());

  for (const element of doc.querySelectorAll('*')) {
    for (const { name } of [...element.attributes]) {
      if (name.startsWith('on')) element.removeAttribute(name);
    }
  }
  // Feste Breiten (oft 600 px) würden im schmalen Popup abgeschnitten.
  for (const element of doc.querySelectorAll('[width], [style*="width" i]')) {
    const { style } = element;
    const attribute = element.getAttribute('width') ?? '';
    const width = parseFloat(/^\s*[\d.]+(px)?\s*$/.test(style.width || attribute) ? style.width || attribute : 0);
    if (parseFloat(style.minWidth) > POPUP_WIDTH) style.setProperty('min-width', '0', 'important');
    if (!(width > POPUP_WIDTH)) continue;
    element.removeAttribute('width');
    style.setProperty('width', '100%', 'important');
    style.maxWidth ||= `${width}px`;
    if (element.localName === 'img') style.setProperty('height', 'auto', 'important');
  }
  for (const link of doc.querySelectorAll('a, area')) {
    if (/^\s*(https?:|mailto:|tel:)/i.test(link.getAttribute('href') ?? '')) {
      link.setAttribute('target', '_blank');
      link.setAttribute('rel', 'noopener noreferrer');
    } else {
      link.removeAttribute('href');
    }
  }
  for (const image of doc.querySelectorAll('img[src]')) {
    const url = inlineImages.get(cidOf(image));
    if (url) image.setAttribute('src', url);
  }

  const styles = [...doc.head.querySelectorAll('style')].map((style) => style.outerHTML).join('');
  const wrapper = doc.createElement('div');
  if (doc.body.bgColor) wrapper.style.backgroundColor = doc.body.bgColor;
  wrapper.style.cssText += doc.body.style.cssText;
  wrapper.append(...doc.body.childNodes);
  return styles + wrapper.outerHTML;
}

/** Content-IDs aller Bilder, die eine HTML-Mail aus ihren eigenen Anhängen zeigt. */
export function findInlineIds(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return [...doc.querySelectorAll('img[src]')].map(cidOf).filter(Boolean);
}

/**
 * @param {{ type: 'html' | 'text', content: string }[]} bodies
 * @param {Map<string, string>} inlineImages Content-ID → data:-URL
 */
export function renderBodies(bodies, inlineImages) {
  const content = bodies
    .map((body) =>
      body.type === 'html' ? cleanHtml(body.content, inlineImages) : textToHtml(body.content),
    )
    .join('<hr>');
  return {
    content,
    isPlain: bodies.every((body) => body.type === 'text'),
    hasRemoteContent: REMOTE_CONTENT.test(content),
  };
}

export function buildDocument(content, { allowRemote, isPlain }) {
  const remote = allowRemote ? ' https: http:' : '';
  // HTML-Mails rechnen mit weißem Grund. Reiner Text folgt dem dunklen Design.
  const colors = isPlain
    ? `:root { color-scheme: light dark; }
  body { background: light-dark(#ffffff, #1b2139); color: light-dark(#141c36, #e9ecf7); }
  a { color: light-dark(#2446c8, #93a9ff); }`
    : `:root { color-scheme: light; }
  body { background: #ffffff; color: #141c36; }`;
  return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:${remote}; font-src data:${remote}">
<meta name="referrer" content="no-referrer">
<base href="https://mail.invalid/" target="_blank">
<style>
  ${colors}
  html { scrollbar-width: thin; }
  body { margin: 18px; font: 15px/1.55 system-ui, sans-serif; overflow-wrap: break-word; }
  img { max-width: 100%; }
  .plain-text { white-space: pre-wrap; }
</style></head><body>${content}</body></html>`;
}
