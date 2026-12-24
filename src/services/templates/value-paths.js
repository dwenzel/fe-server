/**
 * Values of a page or item named by a path, as type definitions and menus name them: a list of
 * property names separated by dots, such as `data.image.alt`. Only own properties are followed.
 */

/** A path a menu entry may take a value of a page from: id, type, or data or metadata and below. */
export const VALUE_PATH = /^(id|type|(data|metadata)(\.[^.]+)*)$/;

/**
 * The value at a path, or undefined if a property on the way is missing.
 * @param {Object} object
 * @param {string} path - e.g. data.header
 */
export function valueAt(object, path) {
  let value = object;
  for (const segment of path.split('.')) {
    value = value !== null && typeof value === 'object' && Object.hasOwn(value, segment) ? value[segment] : undefined;
  }
  return value;
}

/** Property names a path may not name: writing them would change prototypes. */
const UNSAFE_SEGMENTS = new Set(['__proto__', 'prototype', 'constructor']);

/**
 * Whether a path names only property names that can be written safely.
 * @param {string} path - e.g. kicker.docType
 */
export function isSafePath(path) {
  return typeof path === 'string' && path.split('.').every(segment => segment !== '' && !UNSAFE_SEGMENTS.has(segment));
}

/**
 * Puts a value at a path such as kicker.docType, creating the objects on the way and replacing
 * values on the way that are not objects. Objects already on the way are kept. A path that is not
 * safe (see isSafePath) is not written.
 * @param {Object} target
 * @param {string} path
 * @param {*} value
 */
export function setAt(target, path, value) {
  if (!isSafePath(path)) {
    return;
  }
  const segments = path.split('.');
  let object = target;
  for (const segment of segments.slice(0, -1)) {
    if (!Object.hasOwn(object, segment) || object[segment] === null || typeof object[segment] !== 'object') {
      object[segment] = {};
    }
    object = object[segment];
  }
  object[segments[segments.length - 1]] = value;
}
