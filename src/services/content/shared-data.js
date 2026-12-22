/**
 * Shared data: JSON documents published under a name, independent of any page, and available to
 * every template. The active template set names them in its manifest (`shared`). A document can
 * be published for one locale or without locale; a page receives, for each name, the document of
 * its effective locale, else the one without locale, else an empty object.
 */
import { LocalePolicy } from './locales.js';
import { missingFileViolations } from '../files/file-references.js';

export class SharedData {
  /**
   * @param {import('../storage/content-repository.js').ContentRepository} repository
   * @param {Array<string>} names - the names the active template set lists as shared
   * @param {LocalePolicy} [localePolicy] - the locales documents may be published for
   * @param {import('../files/file-store.js').FileStore} [files] - managed files a document may refer to
   */
  constructor(repository, names = [], localePolicy = new LocalePolicy(), files = null) {
    this.repository = repository;
    this.names = names;
    this.localePolicy = localePolicy;
    this.files = files;
  }

  /** A violation for every managed file a document refers to that the server does not hold. */
  checkFiles(document) {
    return missingFileViolations(document, this.files);
  }

  /**
   * Checks a locale given with a request; none stands for the document without locale.
   * @returns {{ locale: string|null } | { message: string }}
   */
  checkLocale(value) {
    if (value === undefined) {
      return { locale: null };
    }
    return this.localePolicy.check(value);
  }

  /**
   * The shared data for a render: every name of the set with its document.
   * @param {string|null|undefined} locale - the effective locale of the page; none for an item rendered by id
   * @returns {Promise<Object>} name -> document
   */
  async forLocale(locale) {
    const data = {};
    for (const name of this.names) {
      const document = (locale ? await this.repository.getShared(name, locale) : null)
        ?? await this.repository.getShared(name, null);
      data[name] = document ?? {};
    }
    return data;
  }
}
