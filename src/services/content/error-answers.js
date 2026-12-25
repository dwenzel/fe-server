/**
 * Error answers of page delivery in HTML.
 *
 * The built-in error page is the last step of an error answer: a small, complete document built
 * here, independent of the active template set. It shows the status and a short message and
 * nothing else: no stack, no links into the API, no name of the server.
 */

const escapeHtml = text => String(text)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

/**
 * The built-in error page.
 * @param {number} status - HTTP status of the answer
 * @param {string} message - a short, generic message, e.g. "Page not found"
 * @returns {string} a complete HTML document
 */
export function builtInErrorPage(status, message) {
  const title = `${escapeHtml(status)} ${escapeHtml(message)}`;
  return '<!DOCTYPE html>\n'
    + '<html>\n'
    + '<head>\n'
    + '  <meta charset="utf-8">\n'
    + '  <meta name="viewport" content="width=device-width, initial-scale=1">\n'
    + `  <title>${title}</title>\n`
    + '  <style>body{font-family:system-ui,sans-serif;margin:4rem auto;max-width:36rem;padding:0 1rem;color:#222}'
    + 'h1{font-size:1.5rem}</style>\n'
    + '</head>\n'
    + '<body>\n'
    + `  <h1>${escapeHtml(status)}</h1>\n`
    + `  <p>${escapeHtml(message)}</p>\n`
    + '</body>\n'
    + '</html>\n';
}

/** The shared document in which the source names its error pages, per locale. */
export const ERRORS_DOCUMENT = 'errors';

const isErrorStatus = key => /^[45]\d\d$/.test(key);

/**
 * HTML error answers of page delivery. An answer is, in this order, the first one that renders:
 *   1. the page the source names for the status in the shared document `errors`;
 *   2. the error template of the active set;
 *   3. the built-in error page.
 * A step that is missing or fails is logged and leads to the next. The status always stays the
 * error status; the context page gives the locale, the shared data and the menus.
 */
export class ErrorAnswers {
  /**
   * @param {Object} options
   * @param {Object} options.repository - the content repository; reads the shared document `errors`
   * @param {Function} options.deliverPage - (id) => the delivered page, or null
   * @param {Function} options.renderPage - (page) => the document of a delivered page, as page delivery renders it
   * @param {Object} [options.documents] - the DocumentRenderer of a Handlebars set, with its error templates
   * @param {Function} [options.sharedFor] - (page) => the shared data and menus of a render for that page
   * @param {Function} options.effectiveLocale - (id) => the effective locale of a stored page
   * @param {Object} options.logger
   */
  constructor({ repository, deliverPage, renderPage, documents = null, sharedFor = null, effectiveLocale, logger }) {
    this.repository = repository;
    this.deliverPage = deliverPage;
    this.renderPage = renderPage;
    this.documents = documents;
    this.sharedFor = sharedFor;
    this.effectiveLocale = effectiveLocale;
    this.logger = logger;
  }

  /**
   * The HTML document of an error answer.
   * @param {number} status - 400 to 599
   * @param {Object} [options]
   * @param {Object|null} [options.context] - the stored page whose locale, shared data and menus apply
   * @param {string} [options.message] - the short message of the built-in page
   * @returns {Promise<string>}
   */
  async html(status, { context = null, message = 'An error occurred' } = {}) {
    let contextPage = null;
    try {
      contextPage = context ? { ...context, locale: await this.effectiveLocale(context.id) } : null;
    } catch (error) {
      this.logger.error(`Error answer ${status}: the context page could not be read: ${error.message}`, error);
    }
    const locale = contextPage && contextPage.locale ? contextPage.locale : undefined;

    const named = await this.namedPage(status, locale);
    if (named) {
      return named;
    }
    if (this.documents && this.documents.hasErrorTemplate(status)) {
      try {
        const shared = this.sharedFor ? await this.sharedFor(contextPage) : {};
        return this.documents.error(status, { shared, locale });
      } catch (error) {
        this.logger.error(`Error answer ${status}: the error template of the set failed: ${error.message}`, error);
      }
    }
    return builtInErrorPage(status, message);
  }

  /**
   * The id of the page the source names for a status: from the document `errors` of the locale,
   * else from the one without locale, like any shared document. Other keys and values are ignored.
   */
  async namedPageId(status, locale) {
    const document = (locale ? await this.repository.getShared(ERRORS_DOCUMENT, locale) : null)
      ?? await this.repository.getShared(ERRORS_DOCUMENT, null);
    if (!document || typeof document !== 'object' || Array.isArray(document)) {
      return null;
    }
    const key = String(status);
    return isErrorStatus(key) && typeof document[key] === 'string' && document[key] !== '' ? document[key] : null;
  }

  async namedPage(status, locale) {
    let id = null;
    try {
      id = await this.namedPageId(status, locale);
      if (!id) {
        return null;
      }
      const page = await this.deliverPage(id);
      if (!page) {
        this.logger.warn(`Error answer ${status}: the page ${id} named in "${ERRORS_DOCUMENT}" is not stored`);
        return null;
      }
      return await this.renderPage(page);
    } catch (error) {
      this.logger.error(`Error answer ${status}: the page ${id} named in "${ERRORS_DOCUMENT}" failed: ${error.message}`, error);
      return null;
    }
  }
}
