/**
 * Complete HTML documents for pages and items, rendered with a Handlebars template set.
 *
 * The template of a page or item is the one its type definition names. The markup goes into the
 * shell template of the set, which receives it as `body` together with the title, the metadata,
 * the effective locale, and the styles and scripts: those of the set first, under its public path
 * with the set hash, then those the page lists in its assets.
 *
 * When the manifest switches on `emailProtection`, the `mailto:` links of the finished document are
 * delivered encrypted (see email-protection.js).
 */
import { HandlebarsSetRenderer } from './handlebars-set-renderer.js';
import { TreeRenderer } from './tree-renderer.js';
import { protectEmailLinks } from './email-protection.js';
import { SetAssets } from './set-assets.js';

export class DocumentRenderer {
  /**
   * @param {Object} prepared - a prepared Handlebars set (see prepareTemplateSet)
   * @param {Object} [options]
   * @param {{ warn: Function }} [options.logger] - for the warnings of the helper `asset`
   */
  constructor(prepared, { logger = null } = {}) {
    this.manifest = prepared.set.manifest;
    // Addresses of the set's static files with the set hash (see set-assets.js)
    this.assets = new SetAssets({
      publicPath: this.manifest.publicPath,
      hash: prepared.set.hash,
      files: prepared.set.staticFiles || new Map(),
      setName: this.manifest.name,
      logger
    });
    this.templates = HandlebarsSetRenderer.fromPrepared(prepared, { assets: this.assets });
    this.tree = new TreeRenderer(this.templates, prepared.types);
  }

  /** The menus the manifest declares; none if it declares none. */
  get menuDeclarations() {
    return this.manifest.menus || {};
  }

  /**
   * The document of a delivered page.
   * @param {Object} page - with slots, selections, metadata, effective locale and assets
   * @param {Object} [options]
   * @param {Object} [options.shared] - the shared data of the render by name: published documents and menus
   */
  page(page, { shared = {} } = {}) {
    const body = this.tree.renderPage(page, { shared, locale: page.locale });
    return this.shell(body, {
      title: (page.metadata && page.metadata.title) || page.name || '',
      metadata: page.metadata || {},
      locale: page.locale,
      assets: Array.isArray(page.assets) ? page.assets : []
    }, shared);
  }

  /**
   * The document of a delivered item.
   * @param {Object} item - with slots and selections
   * @param {Object} [options]
   * @param {Object} [options.shared] - the shared data of the render by name
   */
  item(item, { shared = {} } = {}) {
    const body = this.tree.renderItem(item, { shared });
    return this.shell(body, { title: item.name || '', metadata: {}, locale: undefined, assets: [] }, shared);
  }

  /**
   * Whether the set declares an error template for a status, or for every status (`default`).
   * @param {number} status
   */
  hasErrorTemplate(status) {
    return Boolean(this.errorTemplate(status));
  }

  errorTemplate(status) {
    const errors = this.manifest.errors || {};
    const entry = errors[String(status)] || errors.default;
    return entry ? entry.template : null;
  }

  /**
   * The document of an error answer, from the error template the set declares for the status, or
   * for `default`, inside the shell. The template receives the status; the shell an empty title,
   * empty metadata and the locale of the context. No page assets apply.
   * @param {number} status
   * @param {Object} [options]
   * @param {Object} [options.shared] - the shared data of the context: published documents and menus
   * @param {string} [options.locale] - the effective locale of the context
   * @returns {string|null} the document, or null if the set declares no error template
   */
  error(status, { shared = {}, locale } = {}) {
    const template = this.errorTemplate(status);
    if (!template) {
      return null;
    }
    const body = this.templates.render(template, { status }, { shared, locale });
    return this.shell(body, { title: '', metadata: {}, locale, assets: [] }, shared);
  }

  shell(body, { title, metadata, locale, assets }, shared) {
    const fromSet = file => this.assets.addressOf(file);
    const context = {
      body: this.templates.safe(body),
      title,
      metadata,
      styles: [
        ...this.manifest.styles.map(fromSet),
        ...assets.filter(asset => asset.kind === 'style').map(asset => asset.src)
      ],
      scripts: [
        ...this.manifest.scripts.map(fromSet),
        ...assets.filter(asset => asset.kind === 'script').map(asset => asset.src)
      ]
    };
    if (locale !== undefined) {
      context.locale = locale;
    }
    const html = this.templates.render(this.manifest.shell, context, { shared, locale });
    return this.manifest.emailProtection ? protectEmailLinks(html, this.manifest.emailProtection) : html;
  }
}
