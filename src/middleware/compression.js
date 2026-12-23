/**
 * Compresses responses as they are sent (see config/compression.js).
 *
 * - Brotli or gzip, whichever the client accepts, preferring brotli; only compressible types
 *   (HTML, CSS, JavaScript, JSON, SVG, text) at or above the threshold; adds Vary: Accept-Encoding.
 * - Never compressed: byte-range requests and partial responses (206), responses that already
 *   carry a Content-Encoding (e.g. compressed copies from the page cache) and HEAD requests.
 * - A compressed response carries the entity tag of the uncompressed body as a weak tag: the
 *   content is equivalent, the bytes are not.
 */
import compression from 'compression';

/** The encodings the server compresses with, in order of preference. */
export const ENCODINGS = ['br', 'gzip'];

/**
 * The encoding a response body of a given size is sent in, as the middleware would choose it.
 * @param {Object} req - express request
 * @param {number} size - bytes of the uncompressed body
 * @param {{ enabled: boolean, threshold: number }} settings
 * @returns {'br'|'gzip'|null} null: send it uncompressed
 */
export function chosenEncoding(req, size, settings) {
  const header = req.get('Accept-Encoding');
  if (!settings.enabled || size < settings.threshold || !header) {
    return null;
  }
  const quality = new Map();
  for (const part of header.split(',')) {
    const [name, ...parameters] = part.trim().toLowerCase().split(';');
    const q = parameters.map(parameter => parameter.trim().match(/^q=([0-9.]+)$/)).find(Boolean);
    quality.set(name.trim(), q ? Number(q[1]) : 1);
  }
  const qualityOf = encoding => quality.get(encoding) ?? quality.get('*') ?? 0;
  // the highest quality wins; on a tie, the order of ENCODINGS (brotli first)
  const best = ENCODINGS.reduce((chosen, encoding) => (qualityOf(encoding) > qualityOf(chosen) ? encoding : chosen), ENCODINGS[0]);
  return qualityOf(best) > 0 ? best : null;
}

/** Strong entity tags of compressed responses become weak ones. */
function weakenEntityTags(req, res, next) {
  const writeHead = res.writeHead;
  res.writeHead = function weakeningWriteHead(...args) {
    const tag = res.getHeader('ETag');
    if (res.getHeader('Content-Encoding') && typeof tag === 'string' && !tag.startsWith('W/')) {
      res.setHeader('ETag', `W/${tag}`);
    }
    return writeHead.apply(this, args);
  };
  next();
}

/**
 * @param {{ enabled: boolean, threshold: number, level: number }} settings
 * @returns {Function|null} express middleware, or null when compression is off
 */
export function createCompression(settings) {
  if (!settings.enabled) {
    return null;
  }
  const compress = compression({
    threshold: settings.threshold,
    level: settings.level,
    filter: (req, res) => !req.headers.range && res.statusCode !== 206 && compression.filter(req, res)
  });
  // weakenEntityTags wraps writeHead first, so it runs after compression has set Content-Encoding
  return (req, res, next) => weakenEntityTags(req, res, () => compress(req, res, next));
}
