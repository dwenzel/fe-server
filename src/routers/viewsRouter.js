/**
 * Views of the active template set (see services/views/views.js):
 *
 *   GET /views/<name>?<parameters the view declares>
 *
 * Public and read-only. An undeclared view answers 404, a request the view cannot answer 400 with
 * the violations, other methods 405.
 */
import { Router } from 'express';
import { ViewRequestError } from '../services/views/views.js';
import { markPageResponse } from '../middleware/pageCache.js';

/**
 * @param {import('../services/views/views.js').Views} views
 * @param {Object} [logger]
 */
export function createViewsRouter(views, logger = null) {
  const router = Router();

  router.all('/:name', async (req, res, next) => {
    if (!views.has(req.params.name)) {
      return next();
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return res.status(405).set('Allow', 'GET, HEAD').json({ error: 'Views are read-only' });
    }
    const query = req.originalUrl.indexOf('?');
    const params = new URLSearchParams(query === -1 ? '' : req.originalUrl.slice(query + 1));
    try {
      const answer = await views.answer(req.params.name, params);
      markPageResponse(res, views.lifetimeOf(req.params.name));
      return res.status(200).json(answer);
    } catch (error) {
      if (error instanceof ViewRequestError) {
        return res.status(400).json({ error: 'Invalid view request', violations: error.violations });
      }
      if (logger) {
        logger.error(`View ${req.params.name} failed: ${error.message}`);
      }
      return res.status(500).json({ error: 'The view could not be answered' });
    }
  });

  router.use((req, res) => res.status(404).json({ error: 'Not found' }));
  return router;
}
