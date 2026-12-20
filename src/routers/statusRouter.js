/**
 * Publication status: GET /api/v1/backend/status lists every stored page and independent item
 * with the time and fingerprint of its last publication, so that a source can find out what is
 * missing or outdated on this target.
 */
import { Router } from 'express';
import { validateApiKey } from '../middleware/auth.js';

/**
 * @param {import('../services/storage/content-repository.js').ContentRepository} repository
 * @param {string|null} target - the name of this target
 */
export function createStatusRouter(repository, target) {
  const router = Router();
  router.use(validateApiKey);
  router.get('/', async (req, res) => {
    const { pages, items } = await repository.listPublications();
    res.status(200).json({ target, pages, items });
  });
  return router;
}
