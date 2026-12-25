/**
 * Target guard: a write may state the target it is meant for in the X-Target header. A server
 * answers such a write with 409, and applies nothing, unless the name matches its own. A write
 * that states no target is processed. A server without a name refuses every write that states one.
 *
 * Reads pass, and so do requests without a valid API key: they are refused by the route itself,
 * so that the guard does not answer for a client that may not write. Requests from an address
 * blocked after failed authentications pass as well, without their key being compared, so that
 * the guard's answer does not tell a blocked client whether its key is right.
 */
import { apiKeyMatches, authenticationBlocked } from './auth.js';

export const TARGET_HEADER = 'X-Target';

const READS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * @param {string|null} name - the name of the target this server serves, or null
 */
export function createTargetGuard(name) {
  return (req, res, next) => {
    const stated = req.header(TARGET_HEADER);
    if (READS.has(req.method) || stated === undefined || stated === name || authenticationBlocked(req) || !apiKeyMatches(req.header('X-Api-Key'))) {
      return next();
    }
    const error = name
      ? `This server is the target "${name}"; the request is meant for "${stated}". Nothing was applied.`
      : `This server has no target name (TARGET_NAME); the request is meant for "${stated}". Nothing was applied.`;
    res.status(409).json({ error, target: name });
  };
}
