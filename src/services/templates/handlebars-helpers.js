/**
 * Helpers the server offers to Handlebars templates. A template set cannot add helpers, since
 * that would mean running code from a deployment artefact.
 */
export const HANDLEBARS_HELPERS = {
  uppercase: (str) => (typeof str === 'string' ? str.toUpperCase() : ''),
  lowercase: (str) => (typeof str === 'string' ? str.toLowerCase() : ''),
  json: (obj) => JSON.stringify(obj, null, 2),
  lt: (a, b) => a < b,
  gt: (a, b) => a > b,
  eq: (a, b) => a === b,
  truncate: (str, len) => (typeof str === 'string' ? (str.length > len ? str.substring(0, len) : str) : '')
};
