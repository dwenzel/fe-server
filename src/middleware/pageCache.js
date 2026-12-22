/**
 * Serves page responses from the page cache and keeps new ones (see services/cache/page-cache.js).
 *
 * Placed in front of the pages router. Only GET and HEAD requests without a query string are
 * looked up. On a miss, the response is kept only if the page route marked it as a page delivered
 * with status 200 (markPageResponse), so error pages, lists and items stay out of the cache.
 */
import { PageCache } from '../services/cache/page-cache.js';
import { determineResponseFormat } from '../utils/content-negotiation.js';

/** Marks the response of a request as a delivered page that may be kept. */
export function markPageResponse(res) {
  res.locals.pageCacheable = true;
}

const cacheable = req => (req.method === 'GET' || req.method === 'HEAD') && !req.originalUrl.includes('?');

/**
 * @param {PageCache|null} pageCache - null when the cache is off
 * @param {Object} [logger]
 * @returns {Function} express middleware
 */
export function createPageCacheMiddleware(pageCache, logger = null) {
  return async (req, res, next) => {
    res.set('X-Cache', 'MISS');
    if (!pageCache || !cacheable(req)) {
      return next();
    }
    const key = PageCache.key(determineResponseFormat(req), req.path);
    const generation = pageCache.generation;
    let kept;
    try {
      kept = await pageCache.lookup(key);
    } catch (error) {
      if (logger) {
        logger.error(`Page cache lookup failed: ${error.message}`);
      }
    }
    if (kept) {
      res.set('X-Cache', 'HIT');
      return res.status(200).type(kept.contentType).send(kept.body);
    }
    const send = res.send.bind(res);
    res.send = (body) => {
      res.send = send;
      if (res.locals.pageCacheable && res.statusCode === 200 && (typeof body === 'string' || Buffer.isBuffer(body))) {
        pageCache.store(key, { body, contentType: res.get('Content-Type') }, generation)
          .catch(error => logger && logger.error(`Page cache store failed: ${error.message}`));
      }
      return send(body);
    };
    return next();
  };
}
