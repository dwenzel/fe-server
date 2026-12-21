/**
 * Protection of email links in rendered documents.
 *
 * A link to a `mailto:` address is delivered with `href="#"`, the address encrypted by a character
 * shift in `data-mailto-token` and the shift in `data-mailto-vector`; a script of the template set
 * reverses the shift when the link is clicked. The shift is the one TYPO3 uses, so its decryption
 * script works unchanged. Link text that is the address itself is shown with replacements for `@`
 * and the last dot.
 *
 * The document is scanned for `<a` start tags, outside comments, scripts and styles; everything
 * else is passed on as it is.
 */

/** Character ranges the shift moves within, as code points, both ends included. */
const RANGES = [[0x2b, 0x3a], [0x40, 0x5a], [0x61, 0x7a]];

/**
 * Encrypts a text by moving each character within its range forward by the shift.
 * @param {string} text
 * @param {number} shift
 * @returns {string}
 */
export function encryptMailto(text, shift) {
  let result = '';
  for (const character of text) {
    const code = character.codePointAt(0);
    const range = RANGES.find(([first, last]) => code >= first && code <= last);
    if (!range) {
      result += character;
      continue;
    }
    const [first, last] = range;
    const size = last - first + 1;
    result += String.fromCodePoint(first + ((code - first + shift) % size + size) % size);
  }
  return result;
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };

function decodeEntities(value) {
  return value.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (whole, name) => {
    if (name[0] === '#') {
      const code = name[1] === 'x' || name[1] === 'X' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : whole;
    }
    return Object.hasOwn(ENTITIES, name.toLowerCase()) ? ENTITIES[name.toLowerCase()] : whole;
  });
}

function escapeAttribute(value) {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * The attributes of a start tag, in order, each with its raw source text.
 * @param {string} source - the text between the tag name and the closing `>`
 * @returns {Array<{ name: string, value: string|null, raw: string }>}
 */
function attributesOf(source) {
  const attributes = [];
  const pattern = /([^\s=/>]+)(?:\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let match;
  while ((match = pattern.exec(source)) !== null) {
    const value = match[3] ?? match[4] ?? match[5] ?? null;
    attributes.push({ name: match[1].toLowerCase(), value, raw: match[0] });
  }
  return attributes;
}

/**
 * Where the start tag that begins at `start` ends (the index after `>`), honouring quotes.
 */
function endOfTag(html, start) {
  let quote = null;
  for (let index = start; index < html.length; index++) {
    const character = html[index];
    if (quote) {
      if (character === quote) {
        quote = null;
      }
    } else if (character === '"' || character === "'") {
      // A quote only opens a value directly after `=`, possibly with whitespace between
      const before = html.slice(start, index).trimEnd();
      if (before.endsWith('=')) {
        quote = character;
      }
    } else if (character === '>') {
      return index + 1;
    }
  }
  return -1;
}

/**
 * The address as visible text, with the replacements for `@` and the last dot.
 */
function visibleAddress(address, at, lastDot) {
  let text = address;
  if (lastDot !== undefined) {
    const dot = text.lastIndexOf('.');
    if (dot > text.indexOf('@')) {
      text = text.slice(0, dot) + lastDot + text.slice(dot + 1);
    }
  }
  if (at !== undefined) {
    text = text.replace('@', at);
  }
  return text;
}

/**
 * Rewrites the `mailto:` links of an HTML document.
 * @param {string} html
 * @param {{ shift?: number, at?: string, lastDot?: string }} options - the manifest entry
 * @returns {string}
 */
export function protectEmailLinks(html, { shift = 1, at, lastDot } = {}) {
  if (typeof html !== 'string' || !/mailto:/i.test(html)) {
    return html;
  }
  let result = '';
  // `copied`: up to where the document is in the result; `scan`: where the search goes on
  let copied = 0;
  let scan = 0;
  const lower = html.toLowerCase();
  const after = (from, closing) => {
    const found = lower.indexOf(closing, from);
    return found === -1 ? html.length : found + closing.length;
  };
  while (scan < html.length) {
    const next = html.indexOf('<', scan);
    if (next === -1) {
      break;
    }
    const opening = lower.slice(next, next + 10);
    if (opening.startsWith('<!--')) {
      scan = after(next + 4, '-->');
      continue;
    }
    const raw = opening.match(/^<(script|style)[\s>]/);
    if (raw) {
      scan = after(next, `</${raw[1]}`);
      continue;
    }
    if (!/^<a[\s>]/.test(opening)) {
      scan = next + 1;
      continue;
    }
    const end = endOfTag(html, next);
    if (end === -1) {
      break;
    }
    scan = end;
    const attributes = attributesOf(html.slice(next + 2, end - 1));
    const href = attributes.find(attribute => attribute.name === 'href');
    const url = href && href.value !== null ? decodeEntities(href.value).trim() : '';
    if (!/^mailto:/i.test(url)) {
      continue;
    }
    const kept = attributes
      .filter(attribute => !['href', 'data-mailto-token', 'data-mailto-vector'].includes(attribute.name))
      // A stray quote, as left by a missing closing quote in a template, carries nothing
      .filter(attribute => !/^["']+$/.test(attribute.name))
      .map(attribute => attribute.raw);
    result += html.slice(copied, next)
      + `<a href="#"${kept.map(source => ` ${source}`).join('')} data-mailto-token="${escapeAttribute(encryptMailto(url, shift))}" data-mailto-vector="${shift}">`;
    copied = end;
    // The link text, if it is the address itself
    const close = lower.indexOf('</a', end);
    if (close !== -1 && (at !== undefined || lastDot !== undefined)) {
      const text = html.slice(end, close);
      const address = url.slice('mailto:'.length).split('?')[0];
      if (decodeEntities(text).trim() === address) {
        const leading = text.match(/^\s*/)[0];
        const trailing = text.match(/\s*$/)[0];
        result += leading + escapeAttribute(visibleAddress(address, at, lastDot)) + trailing;
        copied = close;
        scan = close;
      }
    }
  }
  return result + html.slice(copied);
}
