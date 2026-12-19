/**
 * Pages API Middleware
 */
import { Router } from 'express';
import { isValidUUID } from './utils.js';
import { validateApiKey } from './auth.js';
import { validateIdMatch } from './validation.js';
import { LocalePolicy } from '../services/content/locales.js';
import { checkSelectionsInData } from '../services/content/selections.js';

/** Kinds of page assets and the property that names where each is loaded from. */
export const ASSET_KINDS = ['style', 'script'];

class PagesMiddleware {
  /**
   * @param {Object} logger
   * @param {import('../services/content/content-store.js').ContentStore} [contentStore] - holds the page's slots
   * @param {LocalePolicy} [localePolicy] - the locales pages of this site may have
   */
  constructor(logger, contentStore = null, localePolicy = new LocalePolicy()) {
    this.router = Router();
    this.logger = logger;
    this.contentStore = contentStore;
    this.localePolicy = localePolicy;
    this.pages = new Map();
    this.setupRoutes();
  }
  
  /**
   * Find the root page
   * @returns {Object|null} The root page or null if not found
   */
  findRootPage() {
    return Array.from(this.pages.values()).find(page => page.isRoot === true);
  }

  /**
   * Find all child pages for a given parent ID
   * @param {string} parentId - The parent page ID
   * @returns {Array} Array of child pages
   */
  findChildPages(parentId) {
    return Array.from(this.pages.values()).filter(page => page.parent === parentId);
  }

  /**
   * Check if a page has any children
   * @param {string} pageId - The page ID to check
   * @returns {boolean} True if the page has children
   */
  hasChildren(pageId) {
    return this.findChildPages(pageId).length > 0;
  }

  /**
   * Validation middleware for Pages
   */
  validatePage = (req, res, next) => {
    const page = req.body;

    // Check required fields
    if (!page.id) {
      return res.status(400).json({ error: 'Page ID is required' });
    }

    // Validate UUID format
    if (!isValidUUID(page.id)) {
      return res.status(400).json({ error: 'Invalid UUID format for page ID' });
    }

    // Validate isRoot field
    if (page.isRoot !== undefined && typeof page.isRoot !== 'boolean') {
      return res.status(400).json({ error: 'isRoot must be a boolean' });
    }

    // Check if there's already a root page when creating a new root page
    if (page.isRoot === true && req.method === 'POST') {
      const existingRootPage = this.findRootPage();
      
      if (existingRootPage && existingRootPage.id !== page.id) {
        return res.status(400).json({ 
          error: 'A root page already exists. Only one root page is allowed.' 
        });
      }
    }

    // A root page cannot have a parent
    if (page.isRoot === true && page.parent) {
      return res.status(400).json({ error: 'A root page cannot have a parent' });
    }

    // Non-root pages must have a parent
    if (page.isRoot === false && !page.parent) {
      return res.status(400).json({ error: 'Non-root pages must have a parent' });
    }
    
    // Root page must have an empty slug
    if (page.isRoot === true && page.slug && page.slug !== '') {
      return res.status(400).json({ error: 'Root page must have an empty slug or no slug property' });
    }
    
    // Non-root pages must have a non-empty slug
    if (page.isRoot === false && (!page.slug || page.slug === '')) {
      return res.status(400).json({ error: 'Non-root pages must have a non-empty slug' });
    }

    // Validate parent UUID if provided
    if (page.parent && !isValidUUID(page.parent)) {
      return res.status(400).json({ error: 'Invalid UUID format for parent ID' });
    }

    // Validate slug format if provided
    if (page.slug && typeof page.slug !== 'string') {
      return res.status(400).json({ error: 'Slug must be a string' });
    }

    // Validate slug format (allow only letters, numbers, hyphens, and underscores)
    if (page.slug && !/^[a-z0-9-_]+$/i.test(page.slug)) {
      return res.status(400).json({ error: 'Slug can only contain letters, numbers, hyphens, and underscores' });
    }

    // Validate metadata keywords if provided
    if (page.metadata && page.metadata.keywords && !Array.isArray(page.metadata.keywords)) {
      return res.status(400).json({ error: 'Metadata keywords must be an array' });
    }

    // The items array is replaced by slots
    if (page.items !== undefined) {
      return res.status(400).json({ error: 'items is replaced by slots: the page states its items per slot' });
    }

    // Validate type, data, locale, assets and slots; every violation is reported
    const violations = [...this.checkLocale(page), ...this.checkAssets(page)];
    if (this.contentStore) {
      const type = page.type === undefined ? 'default' : page.type;
      const typeViolations = this.checkType(type, page.data);
      violations.push(...typeViolations);
      if (!typeViolations.some(v => v.location === '/type')) {
        const result = this.contentStore.preparePageSlots({ id: page.id, type, slots: page.slots });
        violations.push(...result.violations);
        req.slotsPlan = result.plan;
      }
    } else if (page.slots !== undefined || page.type !== undefined || page.data !== undefined) {
      return res.status(400).json({ error: 'type, data and slots are not supported without a content store' });
    }
    if (violations.length) {
      this.logger.warn(`Invalid page ${page.id}: ${violations.map(v => `${v.location} ${v.message}`).join('; ')}`);
      return res.status(400).json({ error: 'Invalid page', violations });
    }

    next();
  };

  /**
   * Checks the page type and validates the page data against its schema.
   */
  checkType(type, data) {
    if (typeof type !== 'string' || !this.contentStore.typeRegistry.has('page', type)) {
      return [{ location: '/type', message: `undefined page type "${type}"` }];
    }
    const registry = this.contentStore.typeRegistry;
    const result = registry.validate('page', type, data);
    if (result.valid) {
      return checkSelectionsInData(registry.get('page', type), data, registry, '/data');
    }
    return result.violations.map(v => ({
      location: `/data${v.location === '/' ? '' : v.location}`,
      message: v.message
    }));
  }

  /**
   * Checks a given locale against the site's locales and stores it in its canonical spelling.
   */
  checkLocale(page) {
    if (page.locale === undefined) {
      return [];
    }
    const result = this.localePolicy.check(page.locale);
    if (result.message) {
      return [{ location: '/locale', message: result.message }];
    }
    page.locale = result.locale;
    return [];
  }

  /**
   * Checks the page assets: a list of { kind: style|script, src }.
   */
  checkAssets(page) {
    if (page.assets === undefined) {
      return [];
    }
    if (!Array.isArray(page.assets)) {
      return [{ location: '/assets', message: 'assets must be a list' }];
    }
    const violations = [];
    page.assets.forEach((asset, index) => {
      const location = `/assets/${index}`;
      if (!asset || typeof asset !== 'object' || Array.isArray(asset)) {
        violations.push({ location, message: 'an asset must be an object with kind and src' });
        return;
      }
      if (!ASSET_KINDS.includes(asset.kind)) {
        violations.push({ location: `${location}/kind`, message: `kind must be one of: ${ASSET_KINDS.join(', ')}` });
      }
      if (typeof asset.src !== 'string' || asset.src === '') {
        violations.push({ location: `${location}/src`, message: 'src must name where the asset is loaded from' });
      }
    });
    return violations;
  }

  /**
   * The locale of a page, or of its nearest ancestor that has one.
   * @returns {string|undefined}
   */
  effectiveLocale(id) {
    const seen = new Set();
    let page = this.pages.get(id);
    while (page && !seen.has(page.id)) {
      if (page.locale !== undefined) {
        return page.locale;
      }
      seen.add(page.id);
      page = page.parent ? this.pages.get(page.parent) : undefined;
    }
    return undefined;
  }

  /**
   * Stores a page document; its slots are kept by the content store.
   */
  storePage(page, slotsPlan) {
    const document = { ...page };
    delete document.slots;
    if (this.contentStore && slotsPlan) {
      this.contentStore.applySlots('page', page.id, slotsPlan);
    }
    this.pages.set(page.id, document);
  }

  /**
   * A page with its slot entries, or undefined.
   */
  getPageWithSlots(id) {
    const page = this.pages.get(id);
    if (!page || !this.contentStore) {
      return page;
    }
    return { ...page, slots: this.contentStore.publicSlots('page', id) };
  }

  /**
   * The stored pages, without slots.
   * @returns {Array<Object>}
   */
  listPages() {
    return Array.from(this.pages.values());
  }

  /**
   * The ancestors of a page, nearest first; stops at a missing parent or a cycle.
   * @returns {Array<Object>}
   */
  ancestorsOf(id) {
    const ancestors = [];
    const seen = new Set([id]);
    let page = this.pages.get(id);
    while (page && page.parent && !seen.has(page.parent) && this.pages.has(page.parent)) {
      seen.add(page.parent);
      page = this.pages.get(page.parent);
      ancestors.push(page);
    }
    return ancestors;
  }

  /**
   * The URL path of a page from its slugs, e.g. /en/news/article; the root page has /.
   * @returns {string|null} null for an unknown page or a page without slug below the root
   */
  pathOf(id) {
    const page = this.pages.get(id);
    if (!page) {
      return null;
    }
    const segments = [];
    for (const current of [page, ...this.ancestorsOf(id)]) {
      if (current.isRoot === true) {
        break;
      }
      if (!current.slug) {
        return null;
      }
      segments.unshift(current.slug);
    }
    return `/${segments.join('/')}`;
  }

  /**
   * Whether a page lies below another page, at any depth.
   */
  isBelow(id, ancestorId) {
    return this.ancestorsOf(id).some(ancestor => ancestor.id === ancestorId);
  }

  /**
   * A page as it is delivered: with its slot entries and its effective locale.
   */
  getDeliveredPage(id) {
    const page = this.getPageWithSlots(id);
    if (!page) {
      return page;
    }
    const locale = this.effectiveLocale(id);
    return locale === undefined ? page : { ...page, locale };
  }

  // Using validateIdMatch from validation.js module

  /**
   * Setup API routes
   */
  setupRoutes() {
    // Apply API key validation to all routes
    this.router.use(validateApiKey);

    // Routes for Pages
    this.router.post('/', this.validatePage, this.createPage.bind(this));
    this.router.put('/:id', this.validatePage, validateIdMatch, this.updatePage.bind(this));
    this.router.delete('/:id', this.deletePage.bind(this));
    this.router.get('/:id', this.getPage.bind(this));
    this.router.get('/', this.getAllPages.bind(this));
  }

  /**
   * Get all pages
   */
  getAllPages(req, res) {
    const pagesArray = Array.from(this.pages.keys()).map(id => this.getPageWithSlots(id));
    res.status(200).json(pagesArray);
  }

  /**
   * Get a specific page
   */
  getPage(req, res) {
    const id = req.params.id;
    
    if (!this.pages.has(id)) {
      this.logger.warn(`Page not found with ID: ${id}`);
      return res.status(404).json({ error: 'Page not found' });
    }
    
    res.status(200).json(this.getPageWithSlots(id));
  }

  /**
   * Handle page creation
   */
  createPage(req, res) {
    const page = req.body;
    this.storePage(page, req.slotsPlan);
    
    this.logger.info(`Created page with ID: ${page.id}`);
    res.status(201).json({ success: true, id: page.id });
  }

  /**
   * Handle page update
   */
  updatePage(req, res) {
    const id = req.params.id;
    
    if (!this.pages.has(id)) {
      this.logger.warn(`Page not found with ID: ${id}`);
      return res.status(404).json({ error: 'Page not found' });
    }
    
    const page = req.body;
    this.storePage(page, req.slotsPlan);
    
    this.logger.info(`Updated page with ID: ${id}`);
    res.status(200).json({ success: true });
  }

  /**
   * Handle page deletion
   */
  deletePage(req, res) {
    const id = req.params.id;
    
    if (!this.pages.has(id)) {
      this.logger.warn(`Page not found with ID: ${id}`);
      return res.status(404).json({ error: 'Page not found' });
    }
    
    const page = this.pages.get(id);
    
    // A page with child pages cannot be deleted
    if (this.hasChildren(id)) {
      this.logger.warn(`Cannot delete page with children: ${id}`);
      return res.status(400).json({
        error: `Cannot delete ${page.isRoot === true ? 'the root page' : 'a page'} while it has child pages. Delete all child pages first.`
      });
    }
    
    this.pages.delete(id);
    if (this.contentStore) {
      this.contentStore.removePage(id);
    }
    
    this.logger.info(`Deleted page with ID: ${id}`);
    res.status(204).send();
  }

  /**
   * Check if a page exists (used by other middlewares)
   */
  hasPage(id) {
    return this.pages.has(id);
  }

  /**
   * Get the router middleware
   */
  getRouter() {
    return this.router;
  }

  /**
   * Get the data store (for testing)
   */
  getDataStore() {
    return this.pages;
  }
}

export default PagesMiddleware;