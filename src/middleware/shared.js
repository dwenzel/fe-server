/**
 * Shared data API: publish, read, list and remove the shared documents the template set names,
 * and the document `errors`, in which the source names its error pages.
 *
 *   PUT    /api/v1/backend/shared/{name}[?locale=de-DE]   publish or replace a document
 *   GET    /api/v1/backend/shared/{name}[?locale=de-DE]   read it
 *   DELETE /api/v1/backend/shared/{name}[?locale=de-DE]   remove it
 *   GET    /api/v1/backend/shared                         list what is stored, by name and locale
 *
 * Without `locale`, the document applies to every locale that has no document of its own.
 */
import { Router } from 'express';
import { validateApiKey } from './auth.js';
import { ERRORS_DOCUMENT } from '../services/content/error-answers.js';

const isPlainObject = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

export class SharedMiddleware {
  /**
   * @param {Object} logger
   * @param {import('../services/content/shared-data.js').SharedData} sharedData
   */
  constructor(logger, sharedData) {
    this.logger = logger;
    this.sharedData = sharedData;
    this.router = Router();
    this.router.use(validateApiKey);
    this.router.get('/', this.list.bind(this));
    this.router.get('/:name', this.withLocale(this.read.bind(this)));
    this.router.put('/:name', this.withLocale(this.publish.bind(this)));
    this.router.delete('/:name', this.withLocale(this.remove.bind(this)));
  }

  getRouter() {
    return this.router;
  }

  /** Checks the locale of the request and passes it on in canonical spelling, or null for none. */
  withLocale(handler) {
    return (req, res) => {
      const result = this.sharedData.checkLocale(req.query.locale);
      if (result.message) {
        return res.status(400).json({ error: result.message });
      }
      return handler(req, res, result.locale);
    };
  }

  async list(req, res) {
    res.status(200).json(await this.sharedData.repository.listShared());
  }

  async read(req, res, locale) {
    const document = await this.sharedData.repository.getShared(req.params.name, locale);
    if (document === null) {
      return res.status(404).json({ error: `No shared document ${describe(req.params.name, locale)}` });
    }
    res.status(200).json(document);
  }

  async publish(req, res, locale) {
    const { name } = req.params;
    // The source names its error pages in `errors`, whatever the set lists (see error-answers.js)
    if (!this.sharedData.names.includes(name) && name !== ERRORS_DOCUMENT) {
      const names = this.sharedData.names.length ? this.sharedData.names.join(', ') : 'none';
      return res.status(400).json({ error: `${name} is not shared data of the active template set; its shared names: ${names}` });
    }
    if (!isPlainObject(req.body)) {
      return res.status(400).json({ error: 'a shared document must be a JSON object' });
    }
    const violations = this.sharedData.checkFiles(req.body);
    if (violations.length) {
      this.logger.warn(`Invalid shared document ${describe(name, locale)}: ${violations.map(v => `${v.location} ${v.message}`).join('; ')}`);
      return res.status(400).json({ error: 'Invalid shared document', violations });
    }
    const created = await this.sharedData.repository.putShared(name, locale, req.body);
    this.logger.info(`Shared document ${describe(name, locale)} ${created ? 'published' : 'replaced'}`);
    res.status(created ? 201 : 200).json(locale === null ? { name } : { name, locale });
  }

  async remove(req, res, locale) {
    if (!await this.sharedData.repository.removeShared(req.params.name, locale)) {
      return res.status(404).json({ error: `No shared document ${describe(req.params.name, locale)}` });
    }
    this.logger.info(`Shared document ${describe(req.params.name, locale)} removed`);
    res.status(204).send();
  }
}

function describe(name, locale) {
  return locale === null ? `${name} without locale` : `${name} for ${locale}`;
}
