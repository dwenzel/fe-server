/**
 * Serves configured endpoints of other systems under /endpoints/<name> (see
 * services/endpoints/endpoint-proxy.js). GET and HEAD only; other paths and methods pass on.
 */
import { ENDPOINT_PREFIX } from '../config/endpoints.js';

/**
 * @param {import('../services/endpoints/endpoint-proxy.js').EndpointProxy|null} proxy - null without endpoints
 */
export function createEndpointsRouter(proxy) {
  return async (req, res, next) => {
    if (!proxy || (req.method !== 'GET' && req.method !== 'HEAD') || !req.path.startsWith(ENDPOINT_PREFIX)) {
      return next();
    }
    const name = req.path.slice(ENDPOINT_PREFIX.length);
    if (!proxy.has(name)) {
      return res.status(404).json({ error: 'Endpoint not found' });
    }
    const queryStart = req.originalUrl.indexOf('?');
    const rawQuery = queryStart === -1 ? '' : req.originalUrl.slice(queryStart + 1);
    try {
      const answer = await proxy.answer(name, rawQuery, req.headers);
      res.set('X-Cache', answer.cache);
      if (answer.error) {
        return res.status(answer.status).json({ error: answer.error });
      }
      return res.status(answer.status).type(answer.contentType).send(answer.body);
    } catch (error) {
      return next(error);
    }
  };
}
