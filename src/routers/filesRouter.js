/**
 * Managed files (see services/files/file-store.js): upload and existence checks for sources under
 * /api/v1/backend/files, delivery under /files/<digest>/<name>.
 */
import { Router } from 'express';
import { validateApiKey } from '../middleware/auth.js';
import { FileRejected, DIGEST } from '../services/files/file-store.js';
import { FILES_PREFIX } from '../config/files.js';

/** Clients may keep a delivered file: its address changes with its content. */
export const FILE_CACHE_CONTROL = 'public, max-age=31536000, immutable';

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

/**
 * Delivery of /files/<digest>/<name>, GET and HEAD; other paths and methods pass on.
 * @param {import('../services/files/file-store.js').FileStore} store
 */
export function createFilesDeliveryRouter(store) {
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
      res.set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox");
    }
    if (req.headers['if-none-match'] === etag) {
      return res.status(304).end();
    }
    res.set('Content-Length', String(file.size));
    if (req.method === 'HEAD') {
      return res.status(200).end();
    }
    const stream = store.read(digest);
    stream.on('error', next);
    stream.pipe(res);
  };
}
