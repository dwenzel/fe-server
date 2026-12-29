/**
 * Caching headers of page and view answers (see config/client-cache.js): the lifetime the page or
 * view declares, else the operator's default; client errors no-cache, server errors no-store.
 * A header set by a route itself is kept.
 */
import { pageCacheControl } from '../config/client-cache.js';

/**
 * @param {{ pageMaxAge: number, sharedMaxAge: number|null }} settings
 * @returns {Function} express middleware
 */
export function createClientCacheMiddleware(settings) {
  return (req, res, next) => {
    const send = res.send.bind(res);
    res.send = (body) => {
      if (!res.get('Cache-Control')) {
        if (res.statusCode >= 500) {
          res.set('Cache-Control', 'no-store');
        } else if (res.statusCode >= 400) {
          res.set('Cache-Control', 'no-cache');
        } else if (res.locals.pageCacheable && (res.statusCode === 200 || res.locals.pageRedirect)) {
          res.set('Cache-Control', pageCacheControl(settings, res.locals.pageLifetime, res.locals.pageKeepFor));
        }
      }
      return send(body);
    };
    next();
  };
}

/**
 * Marks every answer below a path as not to be kept by any cache (the backend API).
 * @returns {Function} express middleware
 */
export function noStore(req, res, next) {
  res.set('Cache-Control', 'no-store');
  next();
}
