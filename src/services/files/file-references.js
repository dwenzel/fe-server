/**
 * References to managed files in submitted documents: strings that begin with
 * /files/<64 hexadecimal digits>/, as the repository indexes them (see sqlite-repository.js).
 */
export const FILE_REFERENCE = /^\/files\/([0-9a-f]{64})\//;

const escape = segment => String(segment).replace(/~/g, '~0').replace(/\//g, '~1');

/**
 * The file references in a JSON value, with their location as a JSON Pointer.
 * @param {*} value
 * @param {string} [location]
 * @returns {Array<{ digest: string, location: string }>}
 */
export function fileReferences(value, location = '') {
  if (typeof value === 'string') {
    const match = FILE_REFERENCE.exec(value);
    return match ? [{ digest: match[1], location }] : [];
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
