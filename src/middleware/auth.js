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
 * API key validation middleware
 * This is extracted to a separate file so it can be reused across middlewares
 */
export const validateApiKey = (req, res, next) => {
  if (!apiKeyMatches(req.header('X-Api-Key'))) {
    return res.status(401).json({ error: 'Unauthorized: Invalid or missing API key' });
  }

  next();
};
