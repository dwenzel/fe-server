/**
 * Helpers the server offers to Handlebars templates. A template set cannot add helpers, since
 * that would mean running code from a deployment artefact.
 */
import { createDateHelpers } from './date-helpers.js';
import { formatFileSize } from './file-size.js';
import { configuredTimeZone } from '../../config/time.js';

/** Warnings of the helpers go to the server log; loaded only when one is written. */
const helperLogger = {
  warn: (message) => {
    import('../logger.js').then(module => module.default.warn(message)).catch(() => {});
  }
};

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

/**
 * A text shortened to a length: {{truncate text 40}} cuts at exactly 40 characters. With a suffix,
 * {{truncate text 200 "..."}} cuts a longer text at the last whitespace within 200 characters
 * (or at 200 if there is none), trims it and appends the suffix; a text that fits stays unchanged.
 */
function truncate(text, length, ...args) {
  if (typeof text !== 'string') {
    return '';
  }
  const suffix = args.length > 1 && typeof args[0] === 'string' ? args[0] : undefined;
  if (text.length <= length) {
    return text;
  }
  if (suffix === undefined) {
    return text.substring(0, length);
  }
  // A whitespace right after the length still ends a word that fits
  let boundary = Math.min(length, text.length - 1);
  while (boundary > 0 && !/\s/.test(text[boundary])) {
    boundary -= 1;
  }
  const cut = boundary > 0 ? text.substring(0, boundary) : text.substring(0, length);
  return cut.trimEnd() + suffix;
}

export const HANDLEBARS_HELPERS = {
  uppercase: (str) => (typeof str === 'string' ? str.toUpperCase() : ''),
  lowercase: (str) => (typeof str === 'string' ? str.toLowerCase() : ''),
  json: (obj) => JSON.stringify(obj, null, 2),
  lt: (a, b) => a < b,
  gt: (a, b) => a > b,
  eq: (a, b) => a === b,
  truncate,
  formatFileSize,
  ...createDateHelpers({ timeZone: configuredTimeZone(), logger: helperLogger }),
  /** A new object of the named arguments: {{render '@teaser' (object headline=title kicker=(object type=docType))}} */
  object: (...args) => {
    const options = args[args.length - 1];
    return options && isObject(options.hash) ? { ...options.hash } : {};
  },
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
