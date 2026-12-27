/**
 * Backend route of the caches, with the API key:
 *
 *   GET /api/v1/backend/cache/status   figures of the page cache and the endpoint cache, and the
 *                                      process memory to compare them with
 *
 * A cache that is off is given as null.
 */
import { Router } from 'express';
import { validateApiKey } from '../middleware/auth.js';

/**
 * Maps a backend's figures to the names of the answer: bytes instead of size, so the unit is in
 * the name, and the lifetime in seconds.
 * @param {string} backend - the name of the cache backend
 * @param {Object|null} figures - { entries, tags, size, maxSize, ... } and whatever the cache adds
 * @param {number} lifetime - seconds
 * @returns {Object|null}
 */
export function cacheFigures(backend, figures, lifetime) {
  if (!figures) {
    return null;
  }
  const { size, maxSize, lifetime: ownLifetime, ...rest } = figures;
  return { backend, ...rest, bytes: size ?? 0, maxBytes: maxSize ?? null, lifetime: ownLifetime ?? lifetime };
}

/**
 * @param {Object} sources
 * @param {function(): Promise<Object|null>} sources.pageCache - the page cache's figures, or null when it is off
 * @param {function(): Promise<Object|null>} sources.endpointCache - the endpoint cache's figures, or null without endpoints
 * @param {function(): NodeJS.MemoryUsage} [sources.memoryUsage]
 * @returns {Router}
 */
export function createCacheStatusRouter({ pageCache, endpointCache, memoryUsage = () => process.memoryUsage() }) {
  const router = Router();
  router.use(validateApiKey);

  router.get('/status', async (req, res) => {
    const [page, endpoints] = await Promise.all([pageCache(), endpointCache()]);
    const { rss, heapTotal, heapUsed, external } = memoryUsage();
    res.status(200).json({ page, endpoints, memory: { rss, heapTotal, heapUsed, external } });
  });

  return router;
}
