/**
 * Date helpers for Handlebars templates: formatDate, sameDate and daysBetween.
 *
 *   {{formatDate date "EEEE, d. MMMM yyyy"}}          names in the locale of the page (@locale)
 *   {{formatDate date lang.dateFormat locale="en-US"}}
 *   {{#if (sameDate from to "month")}}...{{/if}}
 *   {{#if (gt (daysBetween start end) 1)}}...{{/if}}
 *
 * Values:
 * - `YYYY-MM-DD` is a calendar day, shown as that day wherever the server runs;
 * - a date-time with `Z` or an offset is shown in the configured time zone (TIME_ZONE);
 * - anything else gives an empty string (formatDate), false (sameDate) or no value (daysBetween).
 *
 * Patterns are ICU/Unicode date patterns, of which this subset is supported:
 *   y yy yyyy   year; yy gives the last two digits
 *   M MM        month as number; MMM, MMMM short and long name; L forms like M
 *   d dd        day of the month
 *   E EE EEE    short weekday name; EEEE long name
 *   H HH        hour 0-23; h hh hour 1-12; a the day period (AM/PM in the locale)
 *   m mm s ss   minute, second
 *   'text'      literal text; '' gives a quote
 * Any other letter is shown as it is and logged once per pattern.
 */

const DEFAULT_LOCALE = 'en';

const CALENDAR_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/;

const pad = (number, length) => String(number).padStart(length, '0');

/**
 * Splits a pattern into letter runs and literal text.
 * @returns {Array<{letter: string, length: number}|{text: string}>}
 */
export function tokenize(pattern) {
  const tokens = [];
  let index = 0;
  const literal = text => {
    const last = tokens[tokens.length - 1];
    if (last && last.text !== undefined) {
      last.text += text;
    } else {
      tokens.push({ text });
    }
  };
  while (index < pattern.length) {
    const character = pattern[index];
    if (character === "'") {
      if (pattern[index + 1] === "'") {
        literal("'");
        index += 2;
        continue;
      }
      let text = '';
      index += 1;
      while (index < pattern.length) {
        if (pattern[index] === "'" && pattern[index + 1] === "'") {
          text += "'";
          index += 2;
        } else if (pattern[index] === "'") {
          index += 1;
          break;
        } else {
          text += pattern[index];
          index += 1;
        }
      }
      literal(text);
    } else if (/[A-Za-z]/.test(character)) {
      let length = 1;
      while (pattern[index + length] === character) {
        length += 1;
      }
      tokens.push({ letter: character, length });
      index += length;
    } else {
      literal(character);
      index += 1;
    }
  }
  return tokens;
}

/**
 * Creates the helpers for a time zone.
 * @param {Object} [options]
 * @param {string} [options.timeZone] - IANA name, default UTC
 * @param {{ warn: Function }} [options.logger] - told once per pattern about unsupported letters
 */
export function createDateHelpers({ timeZone = 'UTC', logger } = {}) {
  const formatters = new Map();
  const warned = new Set();

  const formatter = (locale, options) => {
    const key = `${locale}|${JSON.stringify(options)}`;
    if (!formatters.has(key)) {
      formatters.set(key, new Intl.DateTimeFormat(locale, options));
    }
    return formatters.get(key);
  };

  /** A usable locale: the given one if Intl accepts it, else the default. */
  const localeOf = (value) => {
    if (typeof value === 'string' && value !== '') {
      try {
        return Intl.getCanonicalLocales(value)[0];
      } catch {
        // fall back below
      }
    }
    return DEFAULT_LOCALE;
  };

  /**
   * The fields of a value: year, month, day, hour, minute, second, and the instant to take names
   * from (in UTC); null if the value is not a date or date-time.
   */
  const fieldsOf = (value) => {
    if (typeof value !== 'string') {
      return null;
    }
    const day = CALENDAR_DAY.exec(value);
    if (day) {
      const [year, month, date] = day.slice(1).map(Number);
      const instant = new Date(Date.UTC(year, month - 1, date));
      if (instant.getUTCFullYear() !== year || instant.getUTCMonth() !== month - 1 || instant.getUTCDate() !== date) {
        return null;
      }
      return { year, month, day: date, hour: 0, minute: 0, second: 0, instant };
    }
    if (!DATE_TIME.test(value)) {
      return null;
    }
    const moment = new Date(value);
    if (Number.isNaN(moment.getTime())) {
      return null;
    }
    const parts = Object.fromEntries(formatter('en-US', {
      timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric'
    }).formatToParts(moment).map(part => [part.type, part.value]));
    const fields = {
      year: Number(parts.year), month: Number(parts.month), day: Number(parts.day),
      hour: Number(parts.hour) % 24, minute: Number(parts.minute), second: Number(parts.second)
    };
    fields.instant = new Date(Date.UTC(fields.year, fields.month - 1, fields.day, fields.hour, fields.minute, fields.second));
    return fields;
  };

  const name = (locale, options, instant) => formatter(locale, { ...options, timeZone: 'UTC' }).format(instant);

  const dayPeriod = (locale, instant) => {
    const part = formatter(locale, { hour: 'numeric', hourCycle: 'h12', timeZone: 'UTC' })
      .formatToParts(instant).find(entry => entry.type === 'dayPeriod');
    return part ? part.value : (instant.getUTCHours() < 12 ? 'AM' : 'PM');
  };

  /** The text of one letter run, or undefined if it is not supported. */
  const field = ({ letter, length }, fields, locale) => {
    switch (letter) {
      case 'y':
        return length === 2 ? pad(fields.year % 100, 2) : pad(fields.year, length);
      case 'M':
      case 'L':
        if (length <= 2) {
          return pad(fields.month, length);
        }
        return name(locale, { month: length === 3 ? 'short' : 'long' }, fields.instant);
      case 'd':
        return length <= 2 ? pad(fields.day, length) : undefined;
      case 'E':
        return name(locale, { weekday: length <= 3 ? 'short' : 'long' }, fields.instant);
      case 'H':
        return length <= 2 ? pad(fields.hour, length) : undefined;
      case 'h':
        return length <= 2 ? pad(fields.hour % 12 === 0 ? 12 : fields.hour % 12, length) : undefined;
      case 'm':
        return length <= 2 ? pad(fields.minute, length) : undefined;
      case 's':
        return length <= 2 ? pad(fields.second, length) : undefined;
      case 'a':
        return length === 1 ? dayPeriod(locale, fields.instant) : undefined;
      default:
        return undefined;
    }
  };

  /**
   * A value formatted with a pattern.
   * @param {string} value - a date (YYYY-MM-DD) or a date-time with zone
   * @param {string} pattern - an ICU date pattern
   * @param {Object} [options] - the Handlebars options: hash.locale, or @locale of the render
   */
  const format = (value, pattern, options) => {
    const fields = fieldsOf(value);
    if (!fields || typeof pattern !== 'string') {
      return '';
    }
    const hash = options && options.hash ? options.hash : {};
    const data = options && options.data ? options.data : {};
    const locale = localeOf(hash.locale !== undefined ? hash.locale : data.locale);
    const unsupported = [];
    const text = tokenize(pattern).map(token => {
      if (token.text !== undefined) {
        return token.text;
      }
      const result = field(token, fields, locale);
      if (result === undefined) {
        unsupported.push(token.letter.repeat(token.length));
        return token.letter.repeat(token.length);
      }
      return result;
    }).join('');
    if (unsupported.length && !warned.has(pattern)) {
      warned.add(pattern);
      if (logger) {
        logger.warn(`formatDate: the pattern "${pattern}" contains unsupported letters (${unsupported.join(', ')}); they are shown as they are`);
      }
    }
    return text;
  };

  const UNITS = ['year', 'month', 'day'];

  /**
   * Whether two dates or date-times fall in the same year, month (of the same year) or day, as seen
   * in the configured time zone. The unit defaults to day.
   */
  const same = (a, b, unit) => {
    const first = fieldsOf(a);
    const second = fieldsOf(b);
    if (!first || !second) {
      return false;
    }
    const depth = UNITS.indexOf(typeof unit === 'string' ? unit : 'day');
    if (depth === -1) {
      return false;
    }
    return UNITS.slice(0, depth + 1).every(key => first[key] === second[key]);
  };

  const DAY = 24 * 60 * 60 * 1000;

  /**
   * The number of calendar days from one date or date-time to another, as seen in the configured
   * time zone; negative when the second lies before the first, undefined if either is not a date.
   */
  const daysBetween = (a, b) => {
    const first = fieldsOf(a);
    const second = fieldsOf(b);
    if (!first || !second) {
      return undefined;
    }
    const day = fields => Date.UTC(fields.year, fields.month - 1, fields.day);
    return Math.round((day(second) - day(first)) / DAY);
  };

  return {
    formatDate: format,
    sameDate: same,
    daysBetween
  };
}
