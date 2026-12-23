/**
 * Backend routes of the full text search, with the API key:
 *
 *   GET  /api/v1/backend/search/status   engine, features, whether it answers, backlog and last error
 *   POST /api/v1/backend/search/rebuild  queues a rebuild of the whole index; 409 while search is off
 */
import { Router } from 'express';
import { validateApiKey } from '../middleware/auth.js';

/**
 * @param {import('../services/search/search-service.js').SearchService} search
 * @returns {Router}
 */
export function createSearchBackendRouter(search) {
  const router = Router();
  router.use(validateApiKey);

  router.get('/status', async (req, res) => {
    res.status(200).json(await search.status());
  });

  router.post('/rebuild', (req, res) => {
    if (!search.rebuild()) {
      return res.status(409).json({ error: 'Search is off: no search engine is configured or the active template set declares no search section' });
    }
    res.status(202).json({ queued: 'all' });
  });

  return router;
}
