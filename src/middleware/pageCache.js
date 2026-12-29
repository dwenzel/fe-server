/**
 * Serves page responses from the page cache and keeps new ones (see services/cache/page-cache.js).
 *
 * Placed in front of the pages router. Only GET and HEAD requests without a query string are
 * looked up. On a miss, the request is handled in a recording of what it reads (see
 * services/cache/dependencies.js), and the response is kept with those tags, only if the page
 * route marked it as a page delivered with status 200 (markPageResponse), so error pages, lists
 * and items stay out of the cache.
 *
 * With compression on, a hit is sent compressed when the client accepts brotli or gzip. The
 * compressed copy is made once per entry and encoding, on the first hit in that encoding, and kept
 * with the entry, so later hits are not compressed again. Misses are compressed as they are sent
 * (see middleware/compression.js).
 *
 * The Content Security Policy of a page is computed when it is kept and kept with it; a hit is sent
 * with it (see middleware/contentSecurityPolicy.js). An entry kept before policies existed gets its
 * policy computed when it is sent.
 */
import zlib from 'zlib';
import { promisify } from 'util';
import { PageCache } from '../services/cache/page-cache.js';
import { recording } from '../services/cache/dependencies.js';
import { determineResponseFormat } from '../utils/content-negotiation.js';
import { chosenEncoding } from './compression.js';

// Copies are made once per entry, so they use high levels; brotli 11 would take about 50 times as
// long as 9 for a few percent less
const COMPRESS = {
  br: body => promisify(zlib.brotliCompress)(body, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9 } }),
  gzip: body => promisify(zlib.gzip)(body, { level: 9 })
};

const byteLength = body => (Buffer.isBuffer(body) ? body.length : Buffer.byteLength(body));

/** The entity tag of the uncompressed body, as Express would send it, made weak. */
function weakTagOf(req, body) {
  const generate = req.app.get('etag fn');
  const tag = generate ? generate(body, 'utf8') : undefined;
  return tag && !tag.startsWith('W/') ? `W/${tag}` : tag;
}

/**
 * Marks the response of a request as a delivered page that may be kept.
 * @param {Object} res
 * @param {number} [lifetime] - seconds browsers and other caches may keep it (middleware/clientCache.js)
 * @param {Object} [options]
 * @param {number} [options.keepFor] - seconds the page cache, browsers and other caches may keep it
 *   at most, whatever the lifetime; 0 keeps it nowhere
 * @param {boolean} [options.redirect] - the answer of a redirect page: it gets the caching headers
 *   of a page, but the page cache does not keep it
 */
export function markPageResponse(res, lifetime, { keepFor, redirect = false } = {}) {
  res.locals.pageCacheable = true;
  if (redirect) {
    res.locals.pageRedirect = true;
  }
  if (Number.isInteger(lifetime)) {
    res.locals.pageLifetime = lifetime;
  }
  if (Number.isInteger(keepFor)) {
    res.locals.pageKeepFor = Math.max(0, keepFor);
  }
}

const cacheable = req => (req.method === 'GET' || req.method === 'HEAD') && !req.originalUrl.includes('?');

/** The key of a page: its format and path; none for a request with a query string. */
const pageKeyOf = req => (cacheable(req) ? PageCache.key(determineResponseFormat(req), req.path) : null);

/**
 * The key of a view answer: its path and its query string with the parameters in name order, so
 * the same request in another order finds the same answer.
 */
export function viewKeyOf(req) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return null;
  }
  const start = req.originalUrl.indexOf('?');
  const params = new URLSearchParams(start === -1 ? '' : req.originalUrl.slice(start + 1));
  params.sort();
  const query = params.toString();
  return PageCache.key('json', query ? `${req.baseUrl}${req.path}?${query}` : `${req.baseUrl}${req.path}`);
}

/**
 * @param {PageCache|null} pageCache - null when the cache is off
 * @param {Object} [logger]
 * @param {{ enabled: boolean, threshold: number }} [compression] - settings; default off
 * @param {{ policyFor: Function, apply: Function }|null} [contentSecurityPolicy] - see middleware/contentSecurityPolicy.js
 * @param {Object} [options]
 * @param {function(Object): string|null} [options.keyOf] - the key of a request, null for one that is not
 *   looked up; default the format and path of a request without query string (viewKeyOf for views)
 * @returns {Function} express middleware
 */
export function createPageCacheMiddleware(pageCache, logger = null, compression = { enabled: false, threshold: 0 }, contentSecurityPolicy = null,
  { keyOf = pageKeyOf } = {}) {
  /** The kept copy in an encoding, or a new one, which is added to the entry. */
  const copyOf = async (req, key, kept, encoding) => {
    if (kept.encoded[encoding]) {
      return kept.encoded[encoding];
    }
    const copy = { body: await COMPRESS[encoding](kept.body), etag: weakTagOf(req, kept.body) };
    pageCache.addCopy(key, encoding, copy, kept.version)
      .catch(error => logger && logger.error(`Page cache copy failed: ${error.message}`));
    return copy;
  };

  return async (req, res, next) => {
    res.set('X-Cache', 'MISS');
    const key = pageCache ? keyOf(req) : null;
    if (!key) {
      return next();
    }
    const started = pageCache.sequence;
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
      markPageResponse(res, kept.lifetime, { keepFor: kept.keepFor });
      if (contentSecurityPolicy) {
        contentSecurityPolicy.apply(res, kept.policy === undefined ? contentSecurityPolicy.policyFor(kept.body) : kept.policy);
      }
      const encoding = req.method === 'GET' ? chosenEncoding(req, byteLength(kept.body), compression) : null;
      if (encoding) {
        try {
          const copy = await copyOf(req, key, kept, encoding);
          res.vary('Accept-Encoding').set('Content-Encoding', encoding);
          if (copy.etag) {
            res.set('ETag', copy.etag);
          }
          return res.status(200).type(kept.contentType).send(copy.body);
        } catch (error) {
          if (logger) {
            logger.error(`Page cache compression failed: ${error.message}`);
          }
        }
      }
      return res.status(200).type(kept.contentType).send(kept.body);
    }
    const send = res.send.bind(res);
    const read = new Set();
    res.send = (body) => {
      res.send = send;
      // A response that recorded no read could not be removed by any write, so it is not kept
      if (res.locals.pageCacheable && res.statusCode === 200 && read.size > 0 && (typeof body === 'string' || Buffer.isBuffer(body))) {
        // Computed once here, and used for this answer too (middleware/contentSecurityPolicy.js)
        const policy = contentSecurityPolicy ? contentSecurityPolicy.policyFor(body) : null;
        res.locals.pagePolicy = policy;
        pageCache.store(key, { body, contentType: res.get('Content-Type'), policy, lifetime: res.locals.pageLifetime, keepFor: res.locals.pageKeepFor }, started, read)
          .catch(error => logger && logger.error(`Page cache store failed: ${error.message}`));
      }
      return send(body);
    };
    recording(() => next(), read);
    return undefined;
  };
}
