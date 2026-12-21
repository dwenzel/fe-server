/**
 * Helpers the server offers to Handlebars templates. A template set cannot add helpers, since
 * that would mean running code from a deployment artefact.
 */

/** Whether a value is an object with properties, not a list. */
function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * The property names of a helper call: further arguments, lists of names, or both, at any depth.
 * Handlebars passes its options object as the last argument, which is left out.
 */
function namesOf(args) {
  return new Set(args.slice(0, -1).flat(Infinity).filter(name => typeof name === 'string'));
}

export const HANDLEBARS_HELPERS = {
  uppercase: (str) => (typeof str === 'string' ? str.toUpperCase() : ''),
  lowercase: (str) => (typeof str === 'string' ? str.toLowerCase() : ''),
  json: (obj) => JSON.stringify(obj, null, 2),
  lt: (a, b) => a < b,
  gt: (a, b) => a > b,
  eq: (a, b) => a === b,
  truncate: (str, len) => (typeof str === 'string' ? (str.length > len ? str.substring(0, len) : str) : ''),
  /** The object without the named properties: {{render '@box' (omit this "phone")}} */
  omit: (value, ...args) => {
    if (!isObject(value)) {
      return {};
    }
    const names = namesOf(args);
    return Object.fromEntries(Object.entries(value).filter(([key]) => !names.has(key)));
  },
  /** The object with only the named properties: {{render '@box' (pick this "title" "name")}} */
  pick: (value, ...args) => {
    if (!isObject(value)) {
      return {};
    }
    const names = namesOf(args);
    return Object.fromEntries(Object.entries(value).filter(([key]) => names.has(key)));
  }
};
