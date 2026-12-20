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
