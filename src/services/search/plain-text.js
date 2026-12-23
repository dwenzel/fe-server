/**
 * The visible text of rich text, for the search index.
 *
 * Tags are removed; the content of comments, scripts, styles and templates is dropped. Tags of
 * inline elements join the text around them, every other tag separates words (block elements,
 * line breaks, table cells). Character references are decoded, soft hyphens removed and white
 * space collapsed.
 */
import { decodeEntities, endOfTag } from '../templates/html-scan.js';

/** Elements whose tags do not separate words. */
const INLINE = new Set([
  'a', 'abbr', 'b', 'bdi', 'bdo', 'cite', 'code', 'data', 'del', 'dfn', 'em', 'font', 'i', 'ins', 'kbd',
  'mark', 'q', 's', 'samp', 'small', 'span', 'strong', 'sub', 'sup', 'time', 'u', 'var', 'wbr'
]);

/** Elements whose content is not visible text. */
const HIDDEN = ['script', 'style', 'template', 'noscript'];

/**
 * @param {*} html - rich text; anything else than text gives an empty text
 * @returns {string}
 */
export function plainText(html) {
  if (typeof html !== 'string') {
    return '';
  }
  const lower = html.toLowerCase();
  const parts = [];
  let index = 0;
  while (index < html.length) {
    const next = html.indexOf('<', index);
    if (next === -1) {
      parts.push(html.slice(index));
      break;
    }
    parts.push(html.slice(index, next));
    if (lower.startsWith('<!--', next)) {
      const close = lower.indexOf('-->', next + 4);
      index = close === -1 ? html.length : close + 3;
      continue;
    }
    const name = lower.slice(next).match(/^<\/?([a-z][a-z0-9-]*)/);
    if (!name) {
      // A `<` that starts no tag is text
      parts.push('<');
      index = next + 1;
      continue;
    }
    const end = endOfTag(html, next);
    if (end === -1) {
      break;
    }
    index = end;
    const element = name[1];
    if (HIDDEN.includes(element) && lower[next + 1] !== '/') {
      const close = lower.indexOf(`</${element}`, end);
      index = close === -1 ? html.length : endOfTag(html, close);
      if (index === -1) {
        index = html.length;
      }
    }
    if (!INLINE.has(element)) {
      parts.push(' ');
    }
  }
  return decodeEntities(parts.join(''))
    .replace(/\u00ad/g, '')
    .replace(/[\s\u00a0]+/g, ' ')
    .trim();
}
