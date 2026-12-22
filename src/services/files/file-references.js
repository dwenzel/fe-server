/**
 * References to managed files in submitted documents. A reference is the address
 * /files/<64 hexadecimal digits>/ at the start of a string, or inside a string after a quote, `=`,
 * `(`, a comma or white space, as in rich text (`<a href="/files/…">`), `srcset` or CSS `url(…)`.
 * The path of an address on another host (`https://example.org/files/…`) is not a reference.
 * The repository indexes references with the same rule (see sqlite-repository.js).
 */
const FILE_ADDRESS = /(?<![^\s"'=(,])\/files\/([0-9a-f]{64})\//g;

const escape = segment => String(segment).replace(/~/g, '~0').replace(/\//g, '~1');

/**
 * The digests of the managed files a text refers to, each once.
 * @param {string} text
 * @returns {string[]}
 */
export function digestsIn(text) {
  return [...new Set(Array.from(text.matchAll(FILE_ADDRESS), match => match[1]))];
}

/**
 * The file references in a JSON value, with the location of their string as a JSON Pointer.
 * @param {*} value
 * @param {string} [location]
 * @returns {Array<{ digest: string, location: string }>}
 */
export function fileReferences(value, location = '') {
  if (typeof value === 'string') {
    return digestsIn(value).map(digest => ({ digest, location }));
  }
  if (Array.isArray(value)) {
    return value.flatMap((element, index) => fileReferences(element, `${location}/${index}`));
  }
  if (value !== null && typeof value === 'object') {
    return Object.entries(value).flatMap(([key, element]) => fileReferences(element, `${location}/${escape(key)}`));
  }
  return [];
}

/**
 * The digests of the managed files a stored JSON document refers to, each once, as a JSON list;
 * registered as the SQL function file_digests of the content database.
 * @param {string} json
 * @returns {string}
 */
export function fileDigestsOfJson(json) {
  let document;
  try {
    document = JSON.parse(json);
  } catch {
    return '[]';
  }
  return JSON.stringify([...new Set(fileReferences(document).map(reference => reference.digest))]);
}

/**
 * A violation for every reference in a document to a file the store does not hold.
 * @param {*} document
 * @param {import('./file-store.js').FileStore|null} store - without one, nothing is checked
 * @returns {Array<{ location: string, message: string }>}
 */
export function missingFileViolations(document, store) {
  if (!store) {
    return [];
  }
  const references = fileReferences(document);
  const missing = new Set(store.missing(references.map(reference => reference.digest)));
  return references
    .filter(reference => missing.has(reference.digest))
    .map(({ digest, location }) => ({ location, message: `file ${digest} is not held by the server; upload it before the document` }));
}
