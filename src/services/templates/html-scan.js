/**
 * Small helpers for scanning HTML text, shared by email protection and the search text of rich text.
 */

/** Named character references, by exact name; a name not found is tried in lower case. */
const ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', shy: '\u00ad',
  ndash: '\u2013', mdash: '\u2014', hellip: '\u2026', bull: '\u2022', middot: '\u00b7',
  lsquo: '\u2018', rsquo: '\u2019', sbquo: '\u201a', ldquo: '\u201c', rdquo: '\u201d', bdquo: '\u201e',
  laquo: '\u00ab', raquo: '\u00bb', lsaquo: '\u2039', rsaquo: '\u203a',
  euro: '\u20ac', copy: '\u00a9', reg: '\u00ae', trade: '\u2122', deg: '\u00b0', sect: '\u00a7',
  auml: '\u00e4', ouml: '\u00f6', uuml: '\u00fc', Auml: '\u00c4', Ouml: '\u00d6', Uuml: '\u00dc', szlig: '\u00df',
  eacute: '\u00e9', egrave: '\u00e8', aacute: '\u00e1', agrave: '\u00e0', ccedil: '\u00e7',
  Eacute: '\u00c9', Egrave: '\u00c8', Aacute: '\u00c1', Agrave: '\u00c0', Ccedil: '\u00c7'
};

/**
 * Replaces character references (`&amp;`, `&#228;`, `&#xe4;`) by the characters they stand for;
 * unknown references stay as they are.
 * @param {string} value
 * @returns {string}
 */
export function decodeEntities(value) {
  return value.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (whole, name) => {
    if (name[0] === '#') {
      const code = name[1] === 'x' || name[1] === 'X' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
      return Number.isFinite(code) && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    if (Object.hasOwn(ENTITIES, name)) {
      return ENTITIES[name];
    }
    return Object.hasOwn(ENTITIES, name.toLowerCase()) ? ENTITIES[name.toLowerCase()] : whole;
  });
}

/**
 * Where the tag that begins at `start` ends (the index after `>`), honouring quoted attribute values;
 * -1 if it does not end.
 * @param {string} html
 * @param {number} start - index of `<`
 * @returns {number}
 */
export function endOfTag(html, start) {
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
