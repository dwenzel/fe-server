/**
 * The helper formatFileSize for Handlebars templates: a number of bytes as a size with a unit.
 *
 *   {{formatFileSize size}}                    1,23 MB in a de-DE page, 1.23 MB in an en-US page
 *   {{formatFileSize size base=1000 decimals=1 locale="en-US"}}
 *
 * - The unit is the largest of byte, kilobyte, megabyte, gigabyte and terabyte in which the size
 *   is at least one; a unit is 1024 of the next smaller one, or 1000 with base=1000.
 * - At most two decimals, or the number given as decimals; trailing zeros are dropped.
 * - Number and unit are written by Intl in the locale passed, else in the locale of the page
 *   (@locale), else in English.
 * - A value that is not a finite number of zero or more renders as an empty string.
 */

const UNITS = ['byte', 'kilobyte', 'megabyte', 'gigabyte', 'terabyte'];
const DEFAULT_LOCALE = 'en';
const DEFAULT_DECIMALS = 2;
const MAX_DECIMALS = 20;

const formatters = new Map();

function formatter(locale, unit, decimals) {
  const key = `${locale}|${unit}|${decimals}`;
  if (!formatters.has(key)) {
    formatters.set(key, new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'short', maximumFractionDigits: decimals }));
  }
  return formatters.get(key);
}

/** A usable locale: the given one if Intl accepts it, else the default. */
function localeOf(value) {
  if (typeof value === 'string' && value !== '') {
    try {
      return Intl.getCanonicalLocales(value)[0];
    } catch {
      // fall back below
    }
  }
  return DEFAULT_LOCALE;
}

/**
 * @param {*} value - the size in bytes
 * @param {Object} [options] - the Handlebars options: hash.locale, hash.base, hash.decimals; @locale
 * @returns {string}
 */
export function formatFileSize(value, options) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return '';
  }
  const hash = options && options.hash ? options.hash : {};
  const data = options && options.data ? options.data : {};
  const base = hash.base === 1000 || hash.base === '1000' ? 1000 : 1024;
  const decimals = Number.isInteger(Number(hash.decimals)) && hash.decimals !== null && hash.decimals !== ''
    ? Math.min(Math.max(Number(hash.decimals), 0), MAX_DECIMALS)
    : DEFAULT_DECIMALS;
  const locale = localeOf(hash.locale !== undefined ? hash.locale : data.locale);
  let index = 0;
  let size = value;
  while (size >= base && index < UNITS.length - 1) {
    size /= base;
    index += 1;
  }
  return formatter(locale, UNITS[index], decimals).format(size);
}
