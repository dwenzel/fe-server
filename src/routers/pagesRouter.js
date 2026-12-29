/**
 * Pages Router for frontend endpoints and hierarchical slug-based routing
 */
import { Router } from 'express';
import logger from '../services/logger.js';
import { createSlugResolver } from '../middleware/pages/index.js';
import { determineResponseFormat } from '../utils/content-negotiation.js';
import { buildMenus, MenuTree } from '../services/templates/menus.js';
import { menuValuePaths } from '../services/templates/page-tree-cache.js';
import { markPageResponse } from '../middleware/pageCache.js';
import { redirectTarget, withQuery } from '../services/content/redirects.js';
import { builtInErrorPage, ErrorAnswers } from '../services/content/error-answers.js';

/**
 * Creates and configures the Pages router
 * @param {Object} pagesMiddleware - Pages middleware instance
 * @param {Object} itemsMiddleware - Items middleware instance
 * @param {Object} templateRenderer - Template renderer instance
 * @param {Object} [delivery] - ContentDelivery; resolves the item tree and selections of delivered content
 * @param {Object} [typeRegistry] - Type registry; tells which item types are delivered as data
 * @param {Object} [documents] - renders pages and items with the templates their types name; present
 *   for a Handlebars set
 * @param {Object} [sharedData] - SharedData; the published shared documents for the locale of a page
 * @param {Object} [pageTreeCache] - the page tree of the menus, kept between requests; without it,
 *   the pages are read for every request that renders menus
 * @param {Function} [searchData] - (page, query) => the search data of a results page, or null for
 *   any other page (see results-page.js)
 * @param {Object} [recordPages] - RecordPages of the set; resolves addresses below record pages
 * @returns {Router} Configured Express router
 */
export function createPagesRouter(pagesMiddleware, itemsMiddleware, templateRenderer, delivery = null, typeRegistry = null, documents = null, sharedData = null, pageTreeCache = null, searchData = null, recordPages = null) {
  const pagesRouter = Router();

  const deliverPage = async id => {
    const page = await pagesMiddleware.getDeliveredPage(id);
    return delivery ? delivery.page(page) : page;
  };
  const deliverItem = async id => (delivery ? delivery.item(id) : itemsMiddleware.getItem(id));
  // The page tree for navigation, in the form the template renderer reads synchronously
  const pageTreeSource = async () => {
    const tree = await pagesMiddleware.pageTree();
    return {
      findRootPage: () => (tree ? tree.root : null),
      findChildPages: id => (tree ? tree.childrenOf(id) : [])
    };
  };
  // An item of delivery mode `data` has no template: it is always delivered as JSON
  const isDataItem = item => {
    const type = typeRegistry && typeRegistry.get('item', item.type);
    return Boolean(type && type.delivery === 'data');
  };

  // The shared data of a render: the published documents for the locale of the page, and the
  // menus the set declares, derived from the page tree for that page. An item rendered by id has
  // neither a current page nor a locale. The tree is read only if the set declares menus.
  // The page tree of the menus: from the cache if there is one, else read for every request
  const valuePaths = documents ? menuValuePaths(documents.menuDeclarations) : [];
  const menuTree = async () => (pageTreeCache ? pageTreeCache.tree(valuePaths) : new MenuTree(await pagesMiddleware.listPages()));
  // The site's locales, in the order languages menus list them
  const locales = (pagesMiddleware.localePolicy && pagesMiddleware.localePolicy.allowed) || [];
  const sharedFor = async page => {
    const shared = sharedData ? await sharedData.forLocale(page ? page.locale : null) : {};
    const declarations = documents.menuDeclarations;
    if (Object.keys(declarations).length) {
      Object.assign(shared, buildMenus(declarations, await menuTree(), page ? page.id : null, { locales }));
    }
    return shared;
  };

  // Pages and items of a Handlebars set render by type (documents). A set in another language
  // renders them with the generic templates of its language and the page tree for navigation.
  const renderWithEngine = async (page, req) => {
    const parentPage = page.parent && !page.isRoot ? await pagesMiddleware.repository.getPage(page.parent) : null;
    return templateRenderer.renderPage({ ...page, currentYear: new Date().getFullYear() }, {
      req,
      parentPage,
      pagesMiddleware: await pageTreeSource()
    });
  };

  // The document of a delivered page, as page delivery renders it
  const renderPageDocument = async (page, req) => (documents
    ? documents.page(page, { shared: await sharedFor(page) })
    : renderWithEngine(page, req));

  // An error answer in HTML (see error-answers.js): the page the source names for the status,
  // else the error template of the set, else the built-in page; at the requested address, with
  // the error status. The context page gives locale, shared data and menus; without one, the root.
  const sendErrorPage = async (req, res, status, message, context = null) => {
    let html;
    try {
      const answers = new ErrorAnswers({
        repository: pagesMiddleware.repository,
        deliverPage,
        renderPage: page => renderPageDocument(page, req),
        documents,
        sharedFor: documents ? sharedFor : null,
        effectiveLocale: id => pagesMiddleware.effectiveLocale(id),
        logger
      });
      html = await answers.html(status, { context: context || await pagesMiddleware.repository.rootPage(), message });
    } catch (error) {
      logger.error(`Error answer ${status}: ${error.message}`, error);
      html = builtInErrorPage(status, message);
    }
    res.status(status).type('html').send(html);
  };

  // A page or item that cannot be rendered: an error answer without internal details; the cause is logged
  const sendRenderFailure = (req, res, what, context = null) => sendErrorPage(req, res, 500, `The ${what} could not be displayed`, context);

  // Create slug resolver middleware
  const slugResolver = createSlugResolver(pagesMiddleware, recordPages);

  // Apply slug resolver to all routes
  pagesRouter.use(slugResolver);

  // Routes for pages with ID
  pagesRouter.get('/api/v1/pages/:id', async (req, res) => {
    const id = req.params.id;

    if (!(await pagesMiddleware.hasPage(id))) {
      logger.warn(`Page not found with ID: ${id}`);

      // Decide format for error response
      const format = determineResponseFormat(req);

      if (format === 'html') {
        return sendErrorPage(req, res, 404, 'Page not found');
      } else {
        return res.status(404).json({ error: 'Page not found' });
      }
    }

    const page = await deliverPage(id);

    // Determine format (JSON or HTML)
    const format = determineResponseFormat(req);

    if (format === 'html') {
      try {
        const html = await renderPageDocument(page, req);

        res.status(200).type('html').send(html);
      } catch (error) {
        logger.error(`Error rendering page: ${error.message}`, error);
        await sendRenderFailure(req, res, 'page', page);
      }
    } else {
      // Default to JSON response
      res.status(200).json(page);
    }
  });

  // Route for pages list
  pagesRouter.get('/api/v1/pages', async (req, res) => {
    const pagesArray = await pagesMiddleware.listPages();

    // Determine format (JSON or HTML)
    const format = determineResponseFormat(req);

    if (format === 'html') {
      try {
        // Transform pages array for template rendering
        const templateData = {
          title: 'All Pages',
          pages: pagesArray,
          meta: {
            title: 'All Pages',
            description: 'List of all pages stored in Fortlet'
          }
        };

        // Render with the appropriate template
        const html = templateRenderer.renderContent(templateData, 'page', {
          template: templateRenderer.config.listTemplates.page
        });

        res.status(200).type('html').send(html);
      } catch (error) {
        logger.error(`Error rendering pages list: ${error.message}`, error);
        res.status(500).json({ error: 'Failed to render pages list' });
      }
    } else {
      // Default to JSON response
      res.status(200).json(pagesArray);
    }
  });

  // Routes for items
  pagesRouter.get('/api/v1/items/:id', async (req, res) => {
    const id = req.params.id;

    const item = await deliverItem(id);
    if (!item) {
      logger.warn(`Item not found with ID: ${id}`);

      // Decide format for error response
      const format = determineResponseFormat(req);

      if (format === 'html') {
        return sendErrorPage(req, res, 404, 'Item not found');
      } else {
        return res.status(404).json({ error: 'Item not found' });
      }
    }

    // Determine format (JSON or HTML)
    const format = isDataItem(item) ? 'json' : determineResponseFormat(req);

    if (format === 'html') {
      try {
        const html = documents ? documents.item(item, { shared: await sharedFor(null) }) : templateRenderer.renderItem({
          ...item,
          currentYear: new Date().getFullYear()
        }, { req });

        res.status(200).type('html').send(html);
      } catch (error) {
        logger.error(`Error rendering item: ${error.message}`, error);
        await sendRenderFailure(req, res, 'item');
      }
    } else {
      // Default to JSON response
      res.status(200).json(item);
    }
  });

  // Route for items list
  pagesRouter.get('/api/v1/items', async (req, res) => {
    const itemsArray = await itemsMiddleware.listItems();

    // Determine format (JSON or HTML)
    const format = determineResponseFormat(req);

    if (format === 'html') {
      try {
        // Transform items array for template rendering
        const templateData = {
          title: 'All Items',
          items: itemsArray,
          meta: {
            title: 'All Items',
            description: 'List of all items stored in Fortlet'
          }
        };

        // Render with the appropriate template
        const html = templateRenderer.renderContent(templateData, 'item', {
          template: templateRenderer.config.listTemplates.item
        });

        res.status(200).type('html').send(html);
      } catch (error) {
        logger.error(`Error rendering items list: ${error.message}`, error);
        res.status(500).json({ error: 'Failed to render items list' });
      }
    } else {
      // Default to JSON response
      res.status(200).json(itemsArray);
    }
  });

  // Generic page rendering function (used by both root and non-root routes)
  const renderResolvedPage = async (req, res) => {
    // Enhanced debug logging
    logger.info(`renderResolvedPage handling request path: "${req.path}"`);
    logger.info(`Request query params: ${JSON.stringify(req.query)}`);
    logger.info(`resolvedPage set: ${req.resolvedPage ? 'YES' : 'NO'}`);

    if (req.resolvedPage) {
      logger.info(`Resolved page details: ID=${req.resolvedPage.id}, slug="${req.resolvedPage.slug}", name="${req.resolvedPage.name}"`);
    }

    // A record address whose endpoint has no usable answer: 502 or 504 in the record page's context
    if (req.recordFailure) {
      const { status, page: context } = req.recordFailure;
      const message = status === 504 ? 'The source of this page did not answer in time' : 'The source of this page is not available';
      if (determineResponseFormat(req) === 'html') {
        return sendErrorPage(req, res, status, message, context);
      }
      return res.status(status).json({ error: message });
    }

    // A redirect page at its own address: the redirect to its target, in HTML and JSON alike;
    // 404 in its context without a reachable target
    if (req.resolvedPage && req.resolvedPage.redirect !== undefined && !req.record) {
      const target = redirectTarget(await menuTree(), req.resolvedPage);
      if (!target) {
        logger.warn(`Redirect page ${req.resolvedPage.id} at ${req.path} has no reachable target`);
        if (determineResponseFormat(req) === 'html') {
          return sendErrorPage(req, res, 404, 'Page not found', req.resolvedPage);
        }
        return res.status(404).json({ error: 'Page not found' });
      }
      const query = req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?') + 1) : '';
      markPageResponse(res, req.resolvedPage.cache?.maxAge, { redirect: true });
      return res.status(target.status).set('Location', withQuery(target.location, query)).send();
    }

    // Check if slug was resolved to a page
    if (!req.resolvedPage) {
      logger.warn(`No page found for path: ${req.path}`);

      // Decide format for error response
      const format = determineResponseFormat(req);

      if (format === 'html') {
        // The nearest stored page above the address gives the context; without one, the root
        return sendErrorPage(req, res, 404, 'Page not found', req.nearestPage || null);
      } else {
        return res.status(404).json({ error: 'Page not found' });
      }
    }

    const page = (await deliverPage(req.resolvedPage.id)) || req.resolvedPage;
    // A record address: the record, and how long the endpoint answer it came from stays fresh;
    // the answer is kept no longer than that
    const record = req.record ? req.record.record : null;
    const keeping = req.record ? { keepFor: Math.floor(req.record.fresh / 1000) } : {};

    // Determine format (JSON or HTML)
    const format = determineResponseFormat(req);

    if (format === 'html') {
      try {
        let shared = documents ? await sharedFor(page) : null;
        // A results page: its templates receive the search data with the shared data
        const search = documents && searchData ? await searchData(page, req.query) : null;
        if (search) {
          shared = { ...shared, search };
        }
        // A record page at a record address: its templates receive the record with the shared data
        if (documents && record) {
          shared = { ...shared, record };
        }
        const html = documents ? documents.page(page, { shared }) : await renderWithEngine(page, req);

        markPageResponse(res, page.cache?.maxAge, keeping);
        res.status(200).type('html').send(html);
      } catch (error) {
        logger.error(`Error rendering page: ${error.message}`, error);
        await sendRenderFailure(req, res, 'page', page);
      }
    } else {
      // Default to JSON response
      markPageResponse(res, page.cache?.maxAge, keeping);
      res.status(200).json(record ? { ...page, record } : page);
    }
  };

  // Root page route
  pagesRouter.get('/', renderResolvedPage);

  // Define routes for slug-based paths
  // Single level route
  pagesRouter.get('/:slug', renderResolvedPage);

  // Two-level nested route
  pagesRouter.get('/:parent/:child', renderResolvedPage);

  // Three-level nested route (if needed)
  pagesRouter.get('/:parent/:child/:grandchild', renderResolvedPage);

  // Keep this as a fallback, but the more specific routes above should handle most cases
  pagesRouter.use(renderResolvedPage);

  // Error handling middleware. Express recognises an error handler by its four parameters, so
  // `next` stays although it is not called.
  // eslint-disable-next-line no-unused-vars
  pagesRouter.use(async (err, req, res, next) => {
    logger.error(`Pages router error: ${err.stack}`);

    if (determineResponseFormat(req) === 'html') {
      return sendErrorPage(req, res, 500, 'An error occurred');
    }
    res.status(500).json({ error: 'Internal server error' });
  });

  return pagesRouter;
}
