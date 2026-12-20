/**
 * Names the page or item each violation concerns.
 *
 * A violation's location is a JSON Pointer into the submitted document. The page or item it
 * concerns is the innermost one on that path: the submitted document itself, or an item embedded
 * in one of its slots (`/slots/{name}/{index}`), at any depth. A violation at a reference, or in
 * an entry without a valid id, concerns the page or item that holds the slot.
 */
import { isValidUUID } from '../../middleware/utils.js';

/**
 * Splits a JSON Pointer into its unescaped segments.
 * @param {string} pointer
 * @returns {Array<string>}
 */
export function pointerSegments(pointer) {
  if (!pointer) {
    return [];
  }
  return pointer.split('/').slice(1).map(segment => segment.replace(/~1/g, '/').replace(/~0/g, '~'));
}

/**
 * The id of the page or item that the location points into.
 * @param {Object} document - the submitted page or item
 * @param {string} location - JSON Pointer
 * @returns {string|undefined}
 */
export function concernedId(document, location) {
  let id = document && typeof document.id === 'string' && isValidUUID(document.id) ? document.id : undefined;
  let node = document;
  const segments = pointerSegments(location);
  for (let index = 0; index + 2 < segments.length && segments[index] === 'slots'; index += 3) {
    const slots = node && typeof node === 'object' ? node.slots : undefined;
    const entries = slots && typeof slots === 'object' ? slots[segments[index + 1]] : undefined;
    const entry = Array.isArray(entries) ? entries[Number(segments[index + 2])] : undefined;
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      break;
    }
    if (typeof entry.id === 'string' && isValidUUID(entry.id) && !('ref' in entry)) {
      id = entry.id;
    }
    node = entry;
  }
  return id;
}

/**
 * Returns the violations with the id of the page or item each concerns, as first property.
 * @param {Object} document - the submitted page or item
 * @param {Array<{location: string, message: string}>} violations
 * @returns {Array<{id?: string, location: string, message: string}>}
 */
export function withIds(document, violations) {
  return violations.map(violation => {
    const id = concernedId(document, violation.location);
    return id === undefined ? { ...violation } : { id, ...violation };
  });
}
