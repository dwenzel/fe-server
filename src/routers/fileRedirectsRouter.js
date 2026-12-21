/**
 * Provisional redirects of file paths to a file host (FILE_REDIRECTS, see config/file-redirects.js).
 * A GET or HEAD request under a prefix is answered with 307 to the base address followed by the
 * request's path and query as received. The server neither fetches nor checks the file.
 */

/** How long browsers may keep a redirect, in seconds; short, since the mapping is provisional. */
export const REDIRECT_MAX_AGE = 300;

/** Whether a path, as received, has a `.` or `..` segment, also percent-encoded. */
export function hasDotSegment(rawPath) {
  return rawPath.split('/').some(segment => {
    const decoded = segment.replace(/%2e/gi, '.');
    return decoded === '.' || decoded === '..';
  });
}

/**
 * The address a request is redirected to, or null if no prefix applies.
 * @param {Array<{prefix: string, base: string}>} redirects
 * @param {string} url - the request's path and query as received (req.originalUrl)
 * @returns {{target: string}|{notFound: true}|null}
 */
export function redirectFor(redirects, url) {
  const queryStart = url.indexOf('?');
  const rawPath = queryStart === -1 ? url : url.slice(0, queryStart);
  const redirect = redirects.find(({ prefix }) => rawPath.startsWith(prefix));
  if (!redirect) {
    return null;
  }
  if (hasDotSegment(rawPath)) {
    return { notFound: true };
  }
  return { target: redirect.base + url };
}

/**
 * Middleware redirecting requests under the configured prefixes; passes on everything else.
 * @param {Array<{prefix: string, base: string}>} redirects
 */
export function createFileRedirectsRouter(redirects) {
  return (req, res, next) => {
    if (!redirects.length || (req.method !== 'GET' && req.method !== 'HEAD')) {
      return next();
    }
    const result = redirectFor(redirects, req.originalUrl);
    if (!result) {
      return next();
    }
    if (result.notFound) {
      return res.status(404).type('text').send('Not found');
    }
    res.set('Cache-Control', `max-age=${REDIRECT_MAX_AGE}`);
    return res.redirect(307, result.target);
  };
}
