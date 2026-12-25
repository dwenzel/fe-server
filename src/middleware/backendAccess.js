/**
 * Restrictions of the backend API at network level:
 * - With a backend port of its own, a guard decides by the local port a request came in on (which
 *   a client cannot choose): backend paths answer 404 on the public port, and the backend port
 *   serves only the backend API and the health endpoint.
 * - With an allowlist, backend requests from other client addresses answer 403 before their key
 *   is checked, so they are not counted as failed authentications and learn nothing about keys.
 */
import net from 'node:net';
import { clientAddress } from './auth.js';

const notFound = res => res.status(404).json({ error: 'Not found' });

/**
 * @param {Object} options
 * @param {number|null} options.backendPort - the backend port, or null for none
 * @param {string} options.apiVersion - such as v1
 * @returns {import('express').RequestHandler|null} null without a backend port
 */
export function createListenerGuard({ backendPort, apiVersion }) {
  if (backendPort === null) {
    return null;
  }
  const backend = `/api/${apiVersion}/backend`;
  const health = `/api/${apiVersion}/health`;
  return (req, res, next) => {
    const isBackend = req.path === backend || req.path.startsWith(`${backend}/`);
    if (req.socket?.localPort === backendPort) {
      return isBackend || req.path === health ? next() : notFound(res);
    }
    return isBackend ? notFound(res) : next();
  };
}

/**
 * @param {net.BlockList|null} allowed - addresses and ranges that may use the backend API
 * @returns {import('express').RequestHandler|null} null without an allowlist
 */
export function createAddressAllowlist(allowed) {
  if (!allowed) {
    return null;
  }
  return (req, res, next) => {
    const address = clientAddress(req);
    const family = net.isIP(address);
    if (family && allowed.check(address, family === 4 ? 'ipv4' : 'ipv6')) {
      return next();
    }
    return res.status(403).json({ error: 'The backend API is not available from this address' });
  };
}
