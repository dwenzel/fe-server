/**
 * Pages Router for frontend endpoints and hierarchical slug-based routing
 */
import { Router } from 'express';
import logger from '../services/logger.js';
import { createSlugResolver } from '../middleware/pages/index.js';
import { determineResponseFormat } from '../utils/content-negotiation.js';

/**
 * Creates and configures the Pages router
 * @param {Object} pagesMiddleware - Pages middleware instance
 * @param {Object} itemsMiddleware - Items middleware instance
 * @param {Object} templateRenderer - Template renderer instance
 * @param {Object} [delivery] - ContentDelivery; resolves the item tree and selections of delivered content
 * @param {Object} [typeRegistry] - Type registry; tells which item types are delivered as data
 * @param {Object} [documents] - renders pages and items with the templates their types name; used
 *   unless the request names an engine
 * @returns {Router} Configured Express router
 */
export function createPagesRouter(pagesMiddleware, itemsMiddleware, templateRenderer, delivery = null, typeRegistry = null, documents = null) {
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

  // A page or item that cannot be rendered: an error page without internal details; the cause is logged
  const sendRenderFailure = (res, what) => {
    let html;
    try {
      html = templateRenderer.renderError(`The ${what} could not be displayed`, 500);
    } catch (error) {
      logger.error(`Error rendering error page: ${error.message}`, error);
      html = `<!DOCTYPE html><html><head><title>Error</title></head><body><h1>Error 500</h1><p>The ${what} could not be displayed</p></body></html>`;
    }
    res.status(500).type('html').send(html);
  };

  // An engine named in the request renders with that engine's templates as before
  const byType = req => Boolean(documents) && !req.query.engine;

  // Create slug resolver middleware
  const slugResolver = createSlugResolver(pagesMiddleware);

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
        // Render error page
        try {
          const html = templateRenderer.renderError('Page not found', 404);
          return res.status(404).send(html);
        } catch (error) {
          logger.error(`Error rendering error page: ${error.message}`, error);
          return res.status(404).json({ error: 'Page not found' });
        }
      } else {
        return res.status(404).json({ error: 'Page not found' });
      }
    }

    const page = await deliverPage(id);

    // Determine format (JSON or HTML)
    const format = determineResponseFormat(req);

    if (format === 'html') {
      try {
        // Add current date for template
        const currentYear = new Date().getFullYear();

        // Get parent page if this is a child page
        let parentPage = null;
        if (page.parent && !page.isRoot) {
          parentPage = await pagesMiddleware.repository.getPage(page.parent);
        }

        // Render with the appropriate template
        const html = byType(req) ? documents.page(page) : templateRenderer.renderPage({
          ...page,
          currentYear
        }, {
          engine: req.query.engine,
          req,
          parentPage,
          pagesMiddleware: await pageTreeSource() // the page tree for navigation
        });

        res.status(200).type('html').send(html);
      } catch (error) {
        logger.error(`Error rendering page: ${error.message}`, error);
        sendRenderFailure(res, 'page');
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
            description: 'List of all pages in the Frontend Server'
          }
        };

        // Render with the appropriate template
        const html = templateRenderer.renderContent(templateData, 'page', {
          template: templateRenderer.config.listTemplates.page,
          engine: req.query.engine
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
        // Render error page
        try {
          const html = templateRenderer.renderError('Item not found', 404);
          return res.status(404).send(html);
        } catch (error) {
          logger.error(`Error rendering error page: ${error.message}`, error);
          return res.status(404).json({ error: 'Item not found' });
        }
      } else {
        return res.status(404).json({ error: 'Item not found' });
      }
    }

    // Determine format (JSON or HTML)
    const format = isDataItem(item) ? 'json' : determineResponseFormat(req);

    if (format === 'html') {
      try {
        // Add current date for template
        const currentYear = new Date().getFullYear();

        // Render with the appropriate template
        const html = byType(req) ? documents.item(item) : templateRenderer.renderItem({
          ...item,
          currentYear
        }, {
          engine: req.query.engine,
          req
        });

        res.status(200).type('html').send(html);
      } catch (error) {
        logger.error(`Error rendering item: ${error.message}`, error);
        sendRenderFailure(res, 'item');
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
            description: 'List of all items in the Frontend Server'
          }
        };

        // Render with the appropriate template
        const html = templateRenderer.renderContent(templateData, 'item', {
          template: templateRenderer.config.listTemplates.item,
          engine: req.query.engine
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

    // Check if slug was resolved to a page
    if (!req.resolvedPage) {
      logger.warn(`No page found for path: ${req.path}`);

      // Decide format for error response
      const format = determineResponseFormat(req);

      if (format === 'html') {
        // Render error page
        try {
          const html = templateRenderer.renderError('Page not found', 404);
          return res.status(404).send(html);
        } catch (error) {
          logger.error(`Error rendering error page: ${error.message}`, error);
          return res.status(404).json({ error: 'Page not found' });
        }
      } else {
        return res.status(404).json({ error: 'Page not found' });
      }
    }

    const page = (await deliverPage(req.resolvedPage.id)) || req.resolvedPage;

    // Determine format (JSON or HTML)
    const format = determineResponseFormat(req);

    if (format === 'html') {
      try {
        // Add current date for template
        const currentYear = new Date().getFullYear();

        // Get parent page if this is a child page
        let parentPage = null;
        if (page.parent && !page.isRoot) {
          parentPage = await pagesMiddleware.repository.getPage(page.parent);
        }

        // Render with the appropriate template
        const html = byType(req) ? documents.page(page) : templateRenderer.renderPage({
          ...page,
          currentYear
        }, {
          engine: req.query.engine,
          req,
          parentPage,
          pagesMiddleware: await pageTreeSource() // the page tree for navigation
        });

        res.status(200).type('html').send(html);
      } catch (error) {
        logger.error(`Error rendering page: ${error.message}`, error);
        sendRenderFailure(res, 'page');
      }
    } else {
      // Default to JSON response
      res.status(200).json(page);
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

  // Error handling middleware
  pagesRouter.use((err, req, res) => {
    logger.error(`Pages router error: ${err.stack}`);

    // Decide format for error response
    const format = determineResponseFormat(req);

    if (format === 'html') {
      // Render error page
      try {
        const html = templateRenderer.renderError('An error occurred', 500);
        return res.status(500).send(html);
      } catch (error) {
        logger.error(`Error rendering error page: ${error.message}`, error);
        return res.status(500).json({ error: 'Internal server error' });
      }
    } else {
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  return pagesRouter;
}
