/**
 * Unit tests for locales of pages
 */
import { describe, test, expect } from '@jest/globals';
import { canonicalLocale, LocalePolicy, LocaleConfigurationError } from '../../../../src/services/content/locales.js';

describe('canonicalLocale', () => {
  test.each([
    ['de', 'de'],
    ['de-DE', 'de-DE'],
    ['de-de', 'de-DE'],
    ['EN-us', 'en-US'],
    ['es-419', 'es-419'],
    ['zh-hant-tw', 'zh-Hant-TW'],
    ['gsw-CH', 'gsw-CH']
  ])('spells %s as %s', (value, expected) => {
    expect(canonicalLocale(value)).toBe(expected);
  });

  test.each(['', 'english', 'en_US', 'en-', 'e', 'en-USA', 'de-DE-x-private', 'en-US-u-ca-gregory', 42, null])('rejects %p', (value) => {
    expect(canonicalLocale(value)).toBeNull();
  });
});

describe('LocalePolicy', () => {
  test('accepts every well-formed locale when the site lists none', () => {
    const policy = new LocalePolicy();

    expect(policy.check('fr-ca')).toEqual({ locale: 'fr-CA' });
    expect(policy.check('english').message).toMatch(/^locale must be a language/);
  });

  test('accepts only the locales of the site, in any spelling', () => {
    const policy = LocalePolicy.fromList(' de-de, en-US ,,');

    expect(policy.allowed).toEqual(['de-DE', 'en-US']);
    expect(policy.check('DE-de')).toEqual({ locale: 'de-DE' });
    expect(policy.check('de')).toEqual({ message: 'locale "de" is not one of the locales of this site: de-DE, en-US' });
    expect(policy.check('de-ED')).toEqual({ message: 'locale "de-ED" is not one of the locales of this site: de-DE, en-US' });
  });

  test('refuses a configured entry that is not a locale', () => {
    expect(() => LocalePolicy.fromList('de-DE,german,en_US')).toThrow(new LocaleConfigurationError(['german', 'en_US']));
  });
});
