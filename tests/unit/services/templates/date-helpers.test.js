/**
 * Unit tests: formatDate, sameDate, daysBetween and truncate for templates
 */
import { describe, test, expect, jest } from '@jest/globals';
import { createDateHelpers, tokenize } from '../../../../src/services/templates/date-helpers.js';
import { HANDLEBARS_HELPERS } from '../../../../src/services/templates/handlebars-helpers.js';
import { HandlebarsSetRenderer } from '../../../../src/services/templates/handlebars-set-renderer.js';

// Handlebars passes an options object as the last argument of a helper
const call = ({ locale, hash = {} } = {}) => ({ hash, data: locale === undefined ? {} : { locale } });

describe('formatDate', () => {
  const { formatDate } = createDateHelpers({ timeZone: 'Europe/Berlin' });

  test('a pattern from the call, with names in the locale of the page', () => {
    expect(formatDate('2027-03-12', 'EEEE, d. MMMM yyyy', call({ locale: 'de-DE' }))).toBe('Freitag, 12. März 2027');
    expect(formatDate('2027-03-12', 'EEEE, MMMM d, yyyy', call({ locale: 'en-US' }))).toBe('Friday, March 12, 2027');
    expect(formatDate('2027-03-12', 'EEE d MMM yy', call({ locale: 'en-US' }))).toBe('Fri 12 Mar 27');
  });

  test('numbers with and without padding', () => {
    expect(formatDate('2027-03-05', 'dd.MM.yyyy', call())).toBe('05.03.2027');
    expect(formatDate('2027-03-05', 'd.M.y', call())).toBe('5.3.2027');
    expect(formatDate('2027-03-05', 'MM/dd/yyyy', call())).toBe('03/05/2027');
    expect(formatDate('2027-03-05', 'LL', call())).toBe('03');
  });

  test('a locale passed to the helper wins over the locale of the page; without both English', () => {
    expect(formatDate('2027-03-12', 'MMMM', call({ locale: 'de-DE', hash: { locale: 'en-US' } }))).toBe('March');
    expect(formatDate('2027-03-12', 'MMMM', call())).toBe('March');
    expect(formatDate('2027-03-12', 'MMMM', call({ locale: 'not a locale' }))).toBe('March');
  });

  test('a calendar day is not shifted by the time zone', () => {
    const tokyo = createDateHelpers({ timeZone: 'Pacific/Honolulu' }).formatDate;
    expect(tokyo('2027-01-01', 'd.M.yyyy HH:mm', call())).toBe('1.1.2027 00:00');
  });

  test('a date-time is shown in the configured time zone', () => {
    expect(formatDate('2027-03-12T17:30:00Z', 'HH:mm', call())).toBe('18:30');
    expect(formatDate('2027-07-12T17:30:00Z', 'HH:mm', call())).toBe('19:30');
    expect(formatDate('2027-03-12T23:30:00Z', 'd. MMMM, H:mm', call({ locale: 'de-DE' }))).toBe('13. März, 0:30');
    expect(formatDate('2027-03-12T17:30:00+01:00', 'h:mm a', call({ locale: 'en-US' }))).toBe('5:30 PM');
    expect(createDateHelpers().formatDate('2027-03-12T17:30:05.250Z', 'HH:mm:ss', call())).toBe('17:30:05');
  });

  test('quoted literals and the quote itself', () => {
    expect(formatDate('2027-03-12', "d. MMMM 'um' yyyy", call({ locale: 'de-DE' }))).toBe('12. März um 2027');
    expect(formatDate('2027-03-12', "''yy 'o''clock'", call())).toBe("'27 o'clock");
  });

  test('anything that is not an ISO date renders as nothing', () => {
    for (const value of [undefined, null, '', 'tomorrow', '12.03.2027', '2027-02-30', '2027-03-12T17:30:00', 20270312]) {
      expect(formatDate(value, 'dd.MM.yyyy', call())).toBe('');
    }
    expect(formatDate('2027-03-12', undefined, call())).toBe('');
  });

  test('unsupported letters are shown as they are and logged once per pattern', () => {
    const logger = { warn: jest.fn() };
    const helpers = createDateHelpers({ logger });
    expect(helpers.formatDate('2027-03-12', 'yyyy-QQ-D', call())).toBe('2027-QQ-D');
    expect(helpers.formatDate('2027-03-13', 'yyyy-QQ-D', call())).toBe('2027-QQ-D');
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(logger.warn.mock.calls[0][0]).toContain('QQ, D');
  });

  test('tokenizes letter runs and literals', () => {
    expect(tokenize("dd.MM 'at' HH")).toEqual([
      { letter: 'd', length: 2 }, { text: '.' }, { letter: 'M', length: 2 }, { text: ' at ' }, { letter: 'H', length: 2 }
    ]);
  });
});

describe('formatDate in templates', () => {
  test('a pattern taken from shared labels, per locale of the page', () => {
    const templates = new HandlebarsSetRenderer(new Map([['@date', '{{formatDate date lang.dateFormat}}']]));
    const render = (locale, pattern) => templates.render('@date', { date: '2027-03-12', lang: { dateFormat: pattern } }, { locale });

    expect(render('de-DE', 'dd.MM.yyyy')).toBe('12.03.2027');
    expect(render('en-US', 'MM/dd/yyyy')).toBe('03/12/2027');
  });

  test('a range within a month', () => {
    const templates = new HandlebarsSetRenderer(new Map([[
      '@range',
      '{{#if (sameDate from to "month")}}{{formatDate from "d."}}–{{formatDate to "d. MMMM yyyy"}}{{else}}{{formatDate from "d. MMMM yyyy"}} – {{formatDate to "d. MMMM yyyy"}}{{/if}}'
    ]]));

    expect(templates.render('@range', { from: '2027-03-12', to: '2027-03-14' }, { locale: 'de-DE' })).toBe('12.–14. März 2027');
    expect(templates.render('@range', { from: '2027-03-30', to: '2027-04-02' }, { locale: 'de-DE' })).toBe('30. März 2027 – 2. April 2027');
  });
});

describe('sameDate', () => {
  const { sameDate } = createDateHelpers({ timeZone: 'Europe/Berlin' });
  const options = call();

  test('same year, month or day, each including the coarser units', () => {
    expect(sameDate('2027-03-12', '2027-03-14', 'month', options)).toBe(true);
    expect(sameDate('2027-03-12', '2028-03-14', 'month', options)).toBe(false);
    expect(sameDate('2027-03-12', '2027-03-14', 'day', options)).toBe(false);
    expect(sameDate('2027-03-12', '2027-03-12', options)).toBe(true);
  });

  test('across a year boundary', () => {
    expect(sameDate('2027-12-30', '2028-01-02', 'year', options)).toBe(false);
    expect(sameDate('2027-01-02', '2027-12-30', 'year', options)).toBe(true);
  });

  test('a date-time near midnight is compared in the configured time zone', () => {
    expect(sameDate('2027-03-12T23:30:00Z', '2027-03-13', 'day', options)).toBe(true);
    expect(createDateHelpers().sameDate('2027-03-12T23:30:00Z', '2027-03-13', 'day', options)).toBe(false);
  });

  test('an invalid value or unit answers false', () => {
    expect(sameDate('soon', '2027-03-13', 'day', options)).toBe(false);
    expect(sameDate('2027-03-13', undefined, 'day', options)).toBe(false);
    expect(sameDate('2027-03-13', '2027-03-13', 'week', options)).toBe(false);
  });
});

describe('daysBetween', () => {
  const { daysBetween } = createDateHelpers({ timeZone: 'Europe/Berlin' });
  const options = call();

  test('counts calendar days, negative when the second date lies before the first', () => {
    expect(daysBetween('2027-03-12', '2027-03-14', options)).toBe(2);
    expect(daysBetween('2027-03-12', '2027-03-12', options)).toBe(0);
    expect(daysBetween('2027-03-14', '2027-03-12', options)).toBe(-2);
  });

  test('across a year boundary and a change of daylight saving time', () => {
    expect(daysBetween('2027-12-30', '2028-01-02', options)).toBe(3);
    expect(daysBetween('2027-03-27', '2027-03-29', options)).toBe(2);
  });

  test('date-times near midnight count in the configured time zone', () => {
    // 00:30 and 01:30 on 13 March in Berlin; 23:30 on the 12th and 00:30 on the 13th in UTC
    expect(daysBetween('2027-03-12T23:30:00Z', '2027-03-13T00:30:00Z', options)).toBe(0);
    expect(createDateHelpers().daysBetween('2027-03-12T23:30:00Z', '2027-03-13T00:30:00Z', options)).toBe(1);
    expect(daysBetween('2027-03-12', '2027-03-13T23:30:00Z', options)).toBe(2);
  });

  test('gives no value when either is not a date', () => {
    expect(daysBetween('2027-03-12', undefined, options)).toBeUndefined();
    expect(daysBetween('soon', '2027-03-12', options)).toBeUndefined();
    expect(daysBetween('2027-02-30', '2027-03-12', options)).toBeUndefined();
  });

  test('in a template, a missing end renders nothing and the condition is false', () => {
    const templates = new HandlebarsSetRenderer(new Map([[
      '@event',
      '[{{daysBetween start end}}]{{#if (gt (daysBetween start end) 1)}} more than two days{{/if}}'
    ]]));

    expect(templates.render('@event', { start: '2027-03-12', end: '2027-03-14' })).toBe('[2] more than two days');
    expect(templates.render('@event', { start: '2027-03-12', end: '2027-03-13' })).toBe('[1]');
    expect(templates.render('@event', { start: '2027-03-12' })).toBe('[]');
  });
});

describe('truncate', () => {
  const { truncate } = HANDLEBARS_HELPERS;
  const options = call();
  const words = (count) => Array.from({ length: count }, (_, index) => `word${String(index).padStart(2, '0')}`).join(' ');

  test('with a suffix, a longer text is cut at the last word boundary within the length', () => {
    const text = words(50);
    const result = truncate(text, 200, '...', options);

    expect(text.length).toBeGreaterThan(200);
    expect(result.endsWith('...')).toBe(true);
    const kept = result.slice(0, -3);
    expect(kept.length).toBeLessThanOrEqual(200);
    expect(text.startsWith(kept)).toBe(true);
    expect(text[kept.length]).toBe(' ');
  });

  test('a word that ends exactly at the length is kept', () => {
    expect(truncate('one two three', 7, '…', options)).toBe('one two…');
    expect(truncate('one two three', 6, '…', options)).toBe('one…');
  });

  test('without whitespace it is cut at the length', () => {
    expect(truncate('abcdefghij', 4, '...', options)).toBe('abcd...');
  });

  test('a text that fits stays unchanged and without the suffix', () => {
    const text = words(5);
    expect(truncate(text, 200, '...', options)).toBe(text);
  });

  test('without a suffix the text is cut at exactly the length, as before', () => {
    expect(truncate(words(20), 40, options)).toBe(words(20).substring(0, 40));
    expect(truncate(undefined, 40, options)).toBe('');
  });
});
