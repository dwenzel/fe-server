/**
 * Authentication middleware
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import config from '../config.js';

const digest = (value) => createHash('sha256').update(value, 'utf8').digest();

/**
 * Whether a key sent by a client is the configured key. Both are hashed first, so that the
 * comparison takes the same time whatever the content or the length of the key sent.
 * @param {string|undefined} sent - the X-Api-Key header, if any
 * @param {string|null} [configured] - the configured key; the server's by default
 * @returns {boolean}
 */
export function apiKeyMatches(sent, configured = config.api.key) {
  const equal = timingSafeEqual(digest(typeof sent === 'string' ? sent : ''), digest(configured ?? ''));
  return equal && typeof sent === 'string' && typeof configured === 'string' && configured !== '';
}

/**
 * The client address of a request: as Express determines it (following TRUST_PROXY), with an
 * IPv4 address mapped into IPv6 (::ffff:a.b.c.d) given as IPv4.
 * @param {import('express').Request} req
 * @returns {string}
 */
export function clientAddress(req) {
  const address = req.ip ?? req.socket?.remoteAddress ?? 'unknown';
  return address.startsWith('::ffff:') && address.includes('.') ? address.slice(7) : address;
}

/**
 * A middleware that accepts a request only with the configured key. With a limiter, it answers
 * 429 while the client address is blocked, without comparing the key, and counts each failure.
 * @param {ReturnType<typeof import('./authFailureLimiter.js').createAuthFailureLimiter>|null} limiter
 */
export function createApiKeyValidator(limiter) {
  return (req, res, next) => {
    const address = limiter?.enabled ? clientAddress(req) : null;
    const blocked = address === null ? 0 : limiter.blockedFor(address);
    if (blocked > 0) {
      res.set('Retry-After', String(blocked));
      return res.status(429).json({ error: 'Too many failed authentications from this address; try again later' });
    }
    if (!apiKeyMatches(req.header('X-Api-Key'))) {
      if (address !== null) {
        limiter.fail(address);
      }
      return res.status(401).json({ error: 'Unauthorized: Invalid or missing API key' });
    }
    next();
  };
}

let activeLimiter = null;
let activeValidator = createApiKeyValidator(null);

/**
 * Whether the client address of a request is blocked after too many failed authentications.
 * Other middleware that would answer differently for a valid key checks this first, so that a
 * blocked client learns nothing about its keys.
 * @param {import('express').Request} req
 * @returns {boolean}
 */
export function authenticationBlocked(req) {
  return Boolean(activeLimiter?.enabled) && activeLimiter.blockedFor(clientAddress(req)) > 0;
}

/**
 * Sets the limiter that validateApiKey uses; the server does this at start. Without one, failures
 * are not limited.
 * @param {ReturnType<typeof import('./authFailureLimiter.js').createAuthFailureLimiter>|null} limiter
 */
export function useAuthFailureLimiter(limiter) {
  activeLimiter = limiter;
  activeValidator = createApiKeyValidator(limiter);
}

/**
 * API key validation middleware, used by every backend router
 */
export const validateApiKey = (req, res, next) => activeValidator(req, res, next);
