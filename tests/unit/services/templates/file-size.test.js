/**
 * Unit tests: formatFileSize writes a number of bytes as a size with a unit, in the page's locale
 */
import { describe, test, expect } from '@jest/globals';
import { formatFileSize } from '../../../../src/services/templates/file-size.js';
import { HANDLEBARS_HELPERS } from '../../../../src/services/templates/handlebars-helpers.js';
import { HandlebarsSetRenderer } from '../../../../src/services/templates/handlebars-set-renderer.js';

const page = (locale, hash = {}) => ({ hash, data: { locale } });

describe('formatFileSize', () => {
  test('writes the size in the locale of the page', () => {
    expect(formatFileSize(1294336, page('de-DE'))).toBe('1,23 MB');
    expect(formatFileSize(1294336, page('en-US'))).toBe('1.23 MB');
    expect(formatFileSize(512, page('de-DE'))).toBe('512 Byte');
  });

  test('a locale passed to the helper wins; without any, English', () => {
    expect(formatFileSize(1294336, page('de-DE', { locale: 'en-US' }))).toBe('1.23 MB');
    expect(formatFileSize(1294336, { hash: {} })).toBe('1.23 MB');
    expect(formatFileSize(1294336, page('not a locale'))).toBe('1.23 MB');
  });

  test('chooses the largest unit in which the size is at least one', () => {
    const en = page('en-US');
    expect(formatFileSize(0, en)).toBe('0 byte');
    expect(formatFileSize(1023, en)).toBe('1,023 byte');
    expect(formatFileSize(1024, en)).toBe('1 kB');
    expect(formatFileSize(1024 ** 3 * 2, en)).toBe('2 GB');
    expect(formatFileSize(1024 ** 4 * 1.5, en)).toBe('1.5 TB');
    expect(formatFileSize(1024 ** 5, en)).toBe('1,024 TB');
  });

  test('units of 1000, and fewer or more decimals', () => {
    expect(formatFileSize(1500000, page('en-US', { base: 1000 }))).toBe('1.5 MB');
    expect(formatFileSize(1000, page('en-US', { base: '1000' }))).toBe('1 kB');
    expect(formatFileSize(1294336, page('en-US', { decimals: 1 }))).toBe('1.2 MB');
    expect(formatFileSize(1294336, page('en-US', { decimals: 0 }))).toBe('1 MB');
    expect(formatFileSize(1294336, page('en-US', { decimals: 4 }))).toBe('1.2344 MB');
  });

  test.each([undefined, null, '1024', -1, Number.NaN, Infinity, {}])('renders nothing for %p', value => {
    expect(formatFileSize(value, page('de-DE'))).toBe('');
  });

  test('is offered to templates and takes the locale of the render', () => {
    expect(HANDLEBARS_HELPERS.formatFileSize).toBe(formatFileSize);
    const renderer = new HandlebarsSetRenderer(new Map([['@size', '{{formatFileSize size}} / {{formatFileSize size locale="en-US" base=1000}}']]));
    expect(renderer.render('@size', { size: 1500000 }, { locale: 'de-DE' })).toBe('1,43 MB / 1.5 MB');
  });
});
