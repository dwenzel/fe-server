/**
 * Locales of pages: a language (ISO 639, two or three letters), optionally a script
 * (ISO 15924, four letters) and optionally a region (ISO 3166-1, two letters, or
 * UN M.49, three digits), e.g. de, de-DE, es-419, zh-Hant-TW.
 */

const LOCALE_PATTERN = /^[a-z]{2,3}(-[a-z]{4})?(-([a-z]{2}|\d{3}))?$/i;

/**
 * The canonical spelling of a locale (de-de becomes de-DE), or null if the value is not a locale.
 * @param {*} value
 * @returns {string|null}
 */
export function canonicalLocale(value) {
  if (typeof value !== 'string' || !LOCALE_PATTERN.test(value)) {
    return null;
  }
  try {
    const [canonical] = Intl.getCanonicalLocales(value);
    return canonical || null;
  } catch {
    return null;
  }
}

/**
 * Thrown when the configured list of locales contains an entry that is not a locale.
 */
export class LocaleConfigurationError extends Error {
  constructor(invalid) {
    super(`not a locale: ${invalid.join(', ')}`);
    this.name = 'LocaleConfigurationError';
    this.invalid = invalid;
  }
}

/**
 * Decides which locales the pages of this site may have.
 * Without allowed locales, every well-formed locale is accepted.
 */
export class LocalePolicy {
  /**
   * @param {Array<string>} allowed - the site's locales, in any spelling
   */
  constructor(allowed = []) {
    const invalid = allowed.filter(locale => canonicalLocale(locale) === null);
    if (invalid.length) {
      throw new LocaleConfigurationError(invalid);
    }
    this.allowed = [...new Set(allowed.map(canonicalLocale))];
  }

  /**
   * Parses a comma separated list, as given in the environment.
   * @param {string} [list]
   */
  static fromList(list = '') {
    return new LocalePolicy(list.split(',').map(entry => entry.trim()).filter(Boolean));
  }

  /**
   * @param {*} value - the submitted locale
   * @returns {{ locale: string } | { message: string }} the canonical locale, or why it is refused
   */
  check(value) {
    const locale = canonicalLocale(value);
    if (locale === null) {
      return { message: 'locale must be a language with an optional script and region, such as de, de-DE or zh-Hant-TW' };
    }
    if (this.allowed.length && !this.allowed.includes(locale)) {
      return { message: `locale "${locale}" is not one of the locales of this site: ${this.allowed.join(', ')}` };
    }
    return { locale };
  }
}
