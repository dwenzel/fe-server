/**
 * Pages API Middleware
 */
import { Router } from 'express';
import { MAX_LIFETIME } from '../config/client-cache.js';
import { isValidUUID } from './utils.js';
import { validateApiKey } from './auth.js';
import { validateIdMatch } from './validation.js';
import { LocalePolicy } from '../services/content/locales.js';
import { checkSelectionsInData } from '../services/content/selections.js';
import { MemoryRepository } from '../services/storage/memory-repository.js';
import { WriteLock } from '../services/storage/write-lock.js';
import { withIds } from '../services/content/violations.js';
import { publicationOf } from '../services/content/fingerprint.js';

/** The properties of the navigation object of a page and the check of each value. */
const NAVIGATION_PROPERTIES = {
  title: value => (typeof value === 'string' && value !== '') || 'title must be a non-empty string',
  hidden: value => typeof value === 'boolean' || 'hidden must be true or false',
  position: value => Number.isInteger(value) || 'position must be an integer',
  section: value => typeof value === 'boolean' || 'section must be true or false',
  menus: () => true // checked entry by entry, see checkMenuLists
};

/** Field names of a list menu entry that the server sets; `values` of an entry must not use them. */
const LIST_ENTRY_FIELDS = ['title', 'path', 'active', 'current', 'external'];

const isPlainObject = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const isText = value => typeof value === 'string' && value !== '';

/**
 * Checks the menu lists of a page: { name: [{ page, title? } | { url, title }, with optional values] }.
 */
function checkMenuLists(menus) {
  if (!isPlainObject(menus)) {
    return [{ location: '/navigation/menus', message: 'menus must be an object of list names and lists' }];
  }
  const violations = [];
  for (const [name, list] of Object.entries(menus)) {
    const location = `/navigation/menus/${name}`;
    if (name === '') {
      violations.push({ location, message: 'a list name must not be empty' });
    } else if (!Array.isArray(list)) {
      violations.push({ location, message: 'a menu list must be a list of entries' });
    } else {
      list.forEach((entry, index) => violations.push(...checkListEntry(entry, `${location}/${index}`)));
    }
  }
  return violations;
}

function checkListEntry(entry, location) {
  if (!isPlainObject(entry)) {
    return [{ location, message: 'an entry must be an object with page, or with url and title' }];
  }
  const violations = [];
  const unknown = Object.keys(entry).filter(key => !['page', 'url', 'title', 'values'].includes(key));
  unknown.forEach(key => violations.push({ location: `${location}/${key}`, message: `unknown property ${key}; allowed: page, url, title, values` }));
  if (entry.page !== undefined && entry.url !== undefined) {
    violations.push({ location, message: 'an entry has either page or url, not both' });
  } else if (entry.page !== undefined) {
    if (!isValidUUID(entry.page)) {
      violations.push({ location: `${location}/page`, message: 'page must be the id of a page' });
    }
  } else if (entry.url !== undefined) {
    if (!isText(entry.url)) {
      violations.push({ location: `${location}/url`, message: 'url must be a non-empty string' });
    }
    if (entry.title === undefined) {
      violations.push({ location: `${location}/title`, message: 'an entry with url needs a title' });
    }
  } else {
    violations.push({ location, message: 'an entry needs page, or url and title' });
  }
  if (entry.title !== undefined && !isText(entry.title)) {
    violations.push({ location: `${location}/title`, message: 'title must be a non-empty string' });
  }
  if (entry.values !== undefined) {
    if (!isPlainObject(entry.values)) {
      violations.push({ location: `${location}/values`, message: 'values must be an object' });
    } else {
      Object.keys(entry.values).filter(key => LIST_ENTRY_FIELDS.includes(key)).forEach(key => violations.push({
        location: `${location}/values/${key}`, message: `${key} is a field the server sets; values must not use: ${LIST_ENTRY_FIELDS.join(', ')}`
      }));
    }
  }
  return violations;
}

/**
 * Checks the optional navigation object of a page: { title, hidden, position, section }.
 */
function checkNavigation(page) {
  const { navigation } = page;
  if (navigation === undefined) {
    return [];
  }
  if (!navigation || typeof navigation !== 'object' || Array.isArray(navigation)) {
    return [{ location: '/navigation', message: 'navigation must be an object' }];
  }
  return Object.entries(navigation).flatMap(([name, value]) => {
    if (!Object.hasOwn(NAVIGATION_PROPERTIES, name)) {
      return [{ location: `/navigation/${name}`, message: `unknown property ${name}; allowed: ${Object.keys(NAVIGATION_PROPERTIES).join(', ')}` }];
    }
    if (name === 'menus') {
      return checkMenuLists(value);
    }
    const result = NAVIGATION_PROPERTIES[name](value);
    return result === true ? [] : [{ location: `/navigation/${name}`, message: result }];
  });
}

/**
 * Checks the optional cache object of a page: { maxAge }, the seconds browsers and other caches may
 * keep the delivered page.
 */
function checkCache(page) {
  const { cache } = page;
  if (cache === undefined) {
    return [];
  }
  if (!cache || typeof cache !== 'object' || Array.isArray(cache)) {
    return [{ location: '/cache', message: 'cache must be an object with maxAge' }];
  }
  const unknown = Object.keys(cache).filter(name => name !== 'maxAge');
  if (unknown.length > 0) {
    return unknown.map(name => ({ location: `/cache/${name}`, message: `unknown property ${name}; allowed: maxAge` }));
  }
  if (!Number.isInteger(cache.maxAge) || cache.maxAge < 0 || cache.maxAge > MAX_LIFETIME) {
    return [{ location: '/cache/maxAge', message: `maxAge must be a whole number of seconds from 0 to ${MAX_LIFETIME}` }];
  }
  return [];
}

/** The statuses a redirect page may answer with; without one it answers 307. */
export const REDIRECT_STATUSES = [301, 302, 303, 307, 308];

const REDIRECT_TARGETS = ['page', 'firstChild', 'url'];

/** Whether a value is an absolute http or https address. */
function isWebAddress(value) {
  if (typeof value !== 'string') {
    return false;
  }
  try {
    const url = new URL(value);
    return (url.protocol === 'http:' || url.protocol === 'https:') && value.startsWith(`${url.protocol}//`);
  } catch {
    return false;
  }
}

/**
 * Checks the optional redirect of a page: exactly one target, `page` (a page id), `firstChild`
 * (true) or `url` (an http or https address), and an optional `status`. A redirect page has no
 * content of its own, so it carries no type, data or slots.
 */
export function checkRedirect(page) {
  const { redirect } = page;
  if (redirect === undefined) {
    return [];
  }
  const content = ['type', 'data', 'slots']
    .filter(name => page[name] !== undefined)
    .map(name => ({ location: `/${name}`, message: `a redirect page has no ${name}` }));
  if (!redirect || typeof redirect !== 'object' || Array.isArray(redirect)) {
    return [{ location: '/redirect', message: 'redirect must be an object with page, firstChild or url' }, ...content];
  }
  const violations = Object.keys(redirect)
    .filter(name => ![...REDIRECT_TARGETS, 'status'].includes(name))
    .map(name => ({ location: `/redirect/${name}`, message: `unknown property ${name}; allowed: ${[...REDIRECT_TARGETS, 'status'].join(', ')}` }));
  const targets = REDIRECT_TARGETS.filter(name => redirect[name] !== undefined);
  if (targets.length !== 1) {
    violations.push({ location: '/redirect', message: 'redirect must name exactly one target: page, firstChild or url' });
  }
  if (redirect.page !== undefined && (!isValidUUID(redirect.page) || redirect.page === page.id)) {
    violations.push({ location: '/redirect/page', message: redirect.page === page.id ? 'a page cannot redirect to itself' : 'page must be the id of a page' });
  }
  if (redirect.firstChild !== undefined && redirect.firstChild !== true) {
    violations.push({ location: '/redirect/firstChild', message: 'firstChild must be true' });
  }
  if (redirect.url !== undefined && !isWebAddress(redirect.url)) {
    violations.push({ location: '/redirect/url', message: 'url must be an absolute http or https address' });
  }
  if (redirect.status !== undefined && !REDIRECT_STATUSES.includes(redirect.status)) {
    violations.push({ location: '/redirect/status', message: `status must be one of ${REDIRECT_STATUSES.join(', ')}` });
  }
  return [...violations, ...content];
}

/**
 * Checks the optional `translationOf` of a page: the id of the page it translates, not its own.
 * The named page need not be stored: a translation may be published before its original.
 */
function checkTranslation(page) {
  if (page.translationOf === undefined) {
    return [];
  }
  if (typeof page.translationOf !== 'string' || !isValidUUID(page.translationOf)) {
    return [{ location: '/translationOf', message: 'translationOf must be the id of a page' }];
  }
  if (page.translationOf === page.id) {
    return [{ location: '/translationOf', message: 'a page cannot be a translation of itself' }];
  }
  return [];
}

/** Kinds of page assets and the property that names where each is loaded from. */
export const ASSET_KINDS = ['style', 'script'];

class PagesMiddleware {
  /**
   * @param {Object} logger
   * @param {import('../services/content/content-store.js').ContentStore} [contentStore] - checks and holds the page's slots;
   *   pages are stored in its repository. Without it, pages are kept in a repository of their own.
   * @param {LocalePolicy} [localePolicy] - the locales pages of this site may have
   * @param {Object} [pageTreeCache] - the page tree menus are computed from; invalidated after every page write
   */
  constructor(logger, contentStore = null, localePolicy = new LocalePolicy(), pageTreeCache = null) {
    this.router = Router();
    this.logger = logger;
    this.contentStore = contentStore;
    this.repository = contentStore ? contentStore.repository : new MemoryRepository();
    this.writeLock = contentStore ? contentStore.writeLock : new WriteLock();
    this.localePolicy = localePolicy;
    this.pageTreeCache = pageTreeCache;
    this.setupRoutes();
  }

  /**
   * Find the root page
   * @returns {Promise<Object|null>} The root page or null if not found
   */
  async findRootPage() {
    return this.repository.rootPage();
  }

  /**
   * Find all child pages for a given parent ID
   * @param {string} parentId - The parent page ID
   * @returns {Promise<Array>} Array of child pages
   */
  async findChildPages(parentId) {
    return this.repository.childrenOf(parentId);
  }

  /**
   * Check if a page has any children
   * @param {string} pageId - The page ID to check
   * @returns {Promise<boolean>} True if the page has children
   */
  async hasChildren(pageId) {
    return (await this.findChildPages(pageId)).length > 0;
  }

  /**
   * Validation middleware for Pages
   */
  validatePage = async (req, res, next) => {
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
      const existingRootPage = await this.findRootPage();
      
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

    // Validate parent, type, data, locale, assets and slots; every violation is reported
    const violations = [...await this.checkParent(page), ...this.checkLocale(page), ...checkTranslation(page), ...this.checkAssets(page), ...checkNavigation(page), ...checkCache(page), ...checkRedirect(page)];
    if (page.redirect !== undefined) {
      // A redirect page has no content: no type to check, and no items, also none kept from before
      req.slotsPlan = { slots: {}, embedded: [] };
    } else if (this.contentStore) {
      const type = page.type === undefined ? 'default' : page.type;
      const typeViolations = this.checkType(type, page.data);
      violations.push(...typeViolations, ...this.contentStore.checkFiles(page));
      if (!typeViolations.some(v => v.location === '/type')) {
        const result = await this.contentStore.preparePageSlots({ id: page.id, type, slots: page.slots });
        violations.push(...result.violations);
        req.slotsPlan = result.plan;
      }
    } else if (page.slots !== undefined || page.type !== undefined || page.data !== undefined) {
      return res.status(400).json({ error: 'type, data and slots are not supported without a content store' });
    }
    if (violations.length) {
      this.logger.warn(`Invalid page ${page.id}: ${violations.map(v => `${v.location} ${v.message}`).join('; ')}`);
      return res.status(400).json({ error: 'Invalid page', violations: withIds(page, violations) });
    }

    next();
  };

  /**
   * The parent of a page must be stored, and a page cannot be placed below itself.
   */
  async checkParent(page) {
    if (!page.parent) {
      return [];
    }
    if (page.parent === page.id) {
      return [{ location: '/parent', message: 'a page cannot be its own parent' }];
    }
    if (!(await this.repository.hasPage(page.parent))) {
      return [{ location: '/parent', message: `parent page ${page.parent} is not stored` }];
    }
    if (await this.isBelow(page.parent, page.id)) {
      return [{ location: '/parent', message: `parent page ${page.parent} lies below page ${page.id}` }];
    }
    return [];
  }

  /**
   * A route handler that runs the given handlers in turn, as one write: no other write starts
   * before it has finished. A handler that does not call next ends the chain.
   */
  exclusive(...handlers) {
    return (req, res) => this.writeLock.run(async () => {
      for (const handler of handlers) {
        let proceed = false;
        await handler(req, res, () => { proceed = true; });
        if (!proceed) {
          return;
        }
      }
    });
  }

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
   * @returns {Promise<string|undefined>}
   */
  async effectiveLocale(id) {
    const page = await this.repository.getPage(id);
    if (!page) {
      return undefined;
    }
    for (const current of [page, ...await this.ancestorsOf(id)]) {
      if (current.locale !== undefined) {
        return current.locale;
      }
    }
    return undefined;
  }

  /**
   * Stores a page with its slots and records its publication.
   * @returns {Promise<string>} the fingerprint of the published page
   */
  async storePage(page, slotsPlan) {
    const publication = publicationOf(page);
    try {
      await this.repository.replacePage(page, this.contentStore ? slotsPlan || null : null, publication);
    } finally {
      this.pagesChanged();
    }
    return publication.fingerprint;
  }

  /** Marks the page tree of menus outdated; called after every write of a page, also a failed one. */
  pagesChanged() {
    if (this.pageTreeCache) {
      this.pageTreeCache.invalidate();
    }
  }

  /**
   * A page with its slot entries, or null.
   */
  async getPageWithSlots(id) {
    const page = await this.repository.getPage(id);
    if (!page || !this.contentStore) {
      return page;
    }
    return { ...page, slots: await this.contentStore.publicSlots('page', id) };
  }

  /**
   * The stored pages, without slots.
   * @returns {Promise<Array<Object>>}
   */
  async listPages() {
    return this.repository.listPages();
  }

  /**
   * The ancestors of a page, nearest first; stops at a missing parent or a cycle.
   * @returns {Promise<Array<Object>>}
   */
  async ancestorsOf(id) {
    const ancestors = [];
    const seen = new Set([id]);
    let page = await this.repository.getPage(id);
    while (page && page.parent && !seen.has(page.parent)) {
      seen.add(page.parent);
      page = await this.repository.getPage(page.parent);
      if (page) {
        ancestors.push(page);
      }
    }
    return ancestors;
  }

  /**
   * The URL path of a page from its slugs, e.g. /en/news/article; the root page has /.
   * @returns {Promise<string|null>} null for an unknown page or a page without slug below the root
   */
  async pathOf(id) {
    const page = await this.repository.getPage(id);
    if (!page) {
      return null;
    }
    const segments = [];
    for (const current of [page, ...await this.ancestorsOf(id)]) {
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
  async isBelow(id, ancestorId) {
    return (await this.ancestorsOf(id)).some(ancestor => ancestor.id === ancestorId);
  }

  /**
   * A page as it is delivered: with its slot entries and its effective locale.
   */
  async getDeliveredPage(id) {
    const page = await this.getPageWithSlots(id);
    if (!page) {
      return page;
    }
    const locale = await this.effectiveLocale(id);
    return locale === undefined ? page : { ...page, locale };
  }

  /**
   * The page tree from the root, each page with its child pages under `children`, for navigation.
   * @returns {Promise<Object|null>} the root page, or null
   */
  async pageTree() {
    const pages = await this.repository.listPages();
    const byParent = new Map();
    for (const page of pages) {
      if (!byParent.has(page.parent)) {
        byParent.set(page.parent, []);
      }
      byParent.get(page.parent).push(page);
    }
    const root = pages.find(page => page.isRoot === true);
    return root ? { root, childrenOf: id => byParent.get(id) || [] } : null;
  }

  // Using validateIdMatch from validation.js module

  /**
   * Setup API routes
   */
  setupRoutes() {
    // Apply API key validation to all routes
    this.router.use(validateApiKey);

    // Routes for Pages
    // A write validates against the stored state and changes it as one step
    this.router.post('/', this.exclusive(this.validatePage, this.createPage.bind(this)));
    this.router.put('/:id', this.exclusive(this.validatePage, validateIdMatch, this.updatePage.bind(this)));
    this.router.delete('/:id', this.exclusive(this.deletePage.bind(this)));
    this.router.get('/:id', this.getPage.bind(this));
    this.router.get('/', this.getAllPages.bind(this));
  }

  /**
   * Get all pages
   */
  async getAllPages(req, res) {
    const pages = await this.repository.listPages();
    res.status(200).json(await Promise.all(pages.map(page => this.getPageWithSlots(page.id))));
  }

  /**
   * Get a specific page
   */
  async getPage(req, res) {
    const page = await this.getPageWithSlots(req.params.id);
    if (!page) {
      this.logger.warn(`Page not found with ID: ${req.params.id}`);
      return res.status(404).json({ error: 'Page not found' });
    }
    res.status(200).json(page);
  }

  /**
   * Handle page creation
   */
  async createPage(req, res) {
    const page = req.body;
    const fingerprint = await this.storePage(page, req.slotsPlan);

    this.logger.info(`Created page with ID: ${page.id}`);
    res.status(201).json({ success: true, id: page.id, fingerprint });
  }

  /**
   * Handle page update
   */
  async updatePage(req, res) {
    const id = req.params.id;

    if (!(await this.repository.hasPage(id))) {
      this.logger.warn(`Page not found with ID: ${id}`);
      return res.status(404).json({ error: 'Page not found' });
    }

    const fingerprint = await this.storePage(req.body, req.slotsPlan);

    this.logger.info(`Updated page with ID: ${id}`);
    res.status(200).json({ success: true, fingerprint });
  }

  /**
   * Handle page deletion
   */
  async deletePage(req, res) {
    const id = req.params.id;
    const page = await this.repository.getPage(id);

    if (!page) {
      this.logger.warn(`Page not found with ID: ${id}`);
      return res.status(404).json({ error: 'Page not found' });
    }

    // A page with child pages cannot be deleted
    if (await this.hasChildren(id)) {
      this.logger.warn(`Cannot delete page with children: ${id}`);
      return res.status(400).json({
        error: `Cannot delete ${page.isRoot === true ? 'the root page' : 'a page'} while it has child pages. Delete all child pages first.`
      });
    }

    try {
      await this.repository.removePage(id);
    } finally {
      this.pagesChanged();
    }

    this.logger.info(`Deleted page with ID: ${id}`);
    res.status(204).send();
  }

  /**
   * Check if a page exists (used by other middlewares)
   */
  async hasPage(id) {
    return this.repository.hasPage(id);
  }

  /**
   * Get the router middleware
   */
  getRouter() {
    return this.router;
  }
}

export default PagesMiddleware;