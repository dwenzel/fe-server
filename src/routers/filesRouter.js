/**
 * Managed files (see services/files/file-store.js): upload and existence checks for sources under
 * /api/v1/backend/files, delivery under /files/<digest>/<name>.
 */
import { Router } from 'express';
import { validateApiKey } from '../middleware/auth.js';
import { FileRejected, DIGEST } from '../services/files/file-store.js';
import { FILES_PREFIX } from '../config/files.js';
import { POLICY_HEADERS } from '../middleware/contentSecurityPolicy.js';

/** Clients may keep a delivered file: its address changes with its content. */
export const FILE_CACHE_CONTROL = 'public, max-age=31536000, immutable';

// SVG files can hold scripts: they are always sent with this policy, enforced, whatever the mode
export const SVG_POLICY = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox";
// Other managed files, in the mode of CONTENT_SECURITY_POLICY: they display, but cannot run script or reach anything
export const FILE_POLICY = "default-src 'none'; style-src 'unsafe-inline'; sandbox";

/**
 * A body parser that leaves uploads (PUT <mount>/<digest>) alone, so that the backend router reads
 * the content of a file as it is, also when its media type is one the parser handles.
 * @param {Function} parser - e.g. express.json()
 * @param {string} mount - where the backend router is mounted, e.g. /api/v1/backend/files
 */
export function exceptFileUploads(parser, mount) {
  const upload = new RegExp(`^${mount.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/[^/]+$`);
  return (req, res, next) => (req.method === 'PUT' && upload.test(req.path) ? next() : parser(req, res, next));
}

/**
 * The backend router, to be mounted at /api/v1/backend/files.
 * @param {import('../services/files/file-store.js').FileStore} store
 */
export function createFilesBackendRouter(store) {
  const router = Router();
  router.use(validateApiKey);

  router.post('/missing', (req, res) => {
    const digests = req.body && req.body.digests;
    if (!Array.isArray(digests) || !digests.every(digest => typeof digest === 'string')) {
      return res.status(400).json({ error: 'Expected { "digests": [...] } with a list of strings' });
    }
    res.json({ missing: store.missing(digests) });
  });

  router.head('/:digest', (req, res) => {
    res.status(store.has(req.params.digest) ? 200 : 404).end();
  });

  router.put('/:digest', async (req, res, next) => {
    try {
      const declared = req.headers['content-length'] === undefined ? undefined : Number(req.headers['content-length']);
      const result = await store.put(req.params.digest, req.headers['content-type'], req, declared);
      res.status(result.created ? 201 : 200).json({ digest: result.digest, type: result.type, size: result.size });
    } catch (error) {
      if (!(error instanceof FileRejected)) {
        return next(error);
      }
      // the rest of a refused body is not read; the connection is closed after the answer
      res.set('Connection', 'close').status(error.status).json({ error: error.message });
    }
  });

  return router;
}

export const UNSATISFIABLE = Symbol('unsatisfiable');

/**
 * The byte range a Range header asks for, as RFC 9110 defines it for one range: { start, end }
 * with end inclusive, UNSATISFIABLE when it lies beyond the file, or null for the whole file
 * (no header, another unit, several ranges or a malformed one).
 * @param {string|undefined} header
 * @param {number} size
 */
export function byteRange(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(String(header || '').trim());
  if (!match || (match[1] === '' && match[2] === '')) {
    return null;
  }
  if (match[1] === '') {
    const suffix = Number(match[2]);
    return suffix === 0 || size === 0 ? UNSATISFIABLE : { start: Math.max(0, size - suffix), end: size - 1 };
  }
  const start = Number(match[1]);
  const end = match[2] === '' ? size - 1 : Math.min(Number(match[2]), size - 1);
  if (match[2] !== '' && Number(match[2]) < start) {
    return null;
  }
  return start >= size ? UNSATISFIABLE : { start, end };
}

/**
 * Delivery of /files/<digest>/<name>, GET and HEAD; other paths and methods pass on. A single
 * byte range is answered with 206 (If-Range with the ETag respected); several ranges with the
 * whole file.
 * @param {import('../services/files/file-store.js').FileStore} store
 * @param {{ mode: string, reportUri: string|null }} [contentSecurityPolicy] - from config/content-security-policy.js
 */
export function createFilesDeliveryRouter(store, contentSecurityPolicy = { mode: 'off', reportUri: null }) {
  const header = POLICY_HEADERS[contentSecurityPolicy.mode] || null;
  const filePolicy = contentSecurityPolicy.reportUri ? `${FILE_POLICY}; report-uri ${contentSecurityPolicy.reportUri}` : FILE_POLICY;
  return (req, res, next) => {
    if ((req.method !== 'GET' && req.method !== 'HEAD') || !req.path.startsWith(FILES_PREFIX)) {
      return next();
    }
    const [digest, ...name] = req.path.slice(FILES_PREFIX.length).split('/');
    const file = DIGEST.test(digest) && name.length === 1 && name[0] !== '' ? store.get(digest) : null;
    if (!file) {
      return res.status(404).type('text').send('Not found');
    }
    const etag = `"${file.digest}"`;
    res.set({ 'Cache-Control': FILE_CACHE_CONTROL, ETag: etag, 'Content-Type': file.type, 'X-Content-Type-Options': 'nosniff' });
    if (file.type === 'image/svg+xml') {
      res.set('Content-Security-Policy', SVG_POLICY);
    } else if (header) {
      res.set(header, filePolicy);
    }
    res.set('Accept-Ranges', 'bytes');
    if (req.headers['if-none-match'] === etag) {
      return res.status(304).end();
    }
    const ifRange = req.headers['if-range'];
    const range = ifRange === undefined || ifRange === etag ? byteRange(req.headers.range, file.size) : null;
    if (range === UNSATISFIABLE) {
      return res.status(416).set('Content-Range', `bytes */${file.size}`).end();
    }
    if (range) {
      res.status(206).set('Content-Range', `bytes ${range.start}-${range.end}/${file.size}`);
    }
    res.set('Content-Length', String(range ? range.end - range.start + 1 : file.size));
    if (req.method === 'HEAD') {
      return res.end();
    }
    const stream = store.read(digest, range || undefined);
    stream.on('error', next);
    stream.pipe(res);
  };
}
