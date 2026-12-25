/**
 * CORS_ORIGINS: which origins may read public content cross-origin (see middleware/cors.js).
 *
 *   *              any origin (default)
 *   off            no CORS headers at all
 *   a,b,...        only these origins: scheme, host and optional port, without a path
 */

/**
 * Thrown when CORS_ORIGINS cannot be used; names the setting.
 */
export class CorsConfigurationError extends Error {
  constructor(message) {
    super(`CORS_ORIGINS: ${message}`);
    this.name = 'CorsConfigurationError';
  }
}

function origin(entry) {
  let url;
  try {
    url = new URL(entry);
  } catch {
    throw new CorsConfigurationError(`"${entry}" is not an origin such as https://www.example.org`);
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.origin !== entry) {
    throw new CorsConfigurationError(`"${entry}" is not an origin such as https://www.example.org (scheme, host and port only, no path or trailing slash)`);
  }
  return entry;
}

/**
 * @param {Object} env - e.g. process.env
 * @returns {{ enabled: boolean, origins: '*'|string[] }}
 * @throws {CorsConfigurationError}
 */
export function corsFrom(env) {
  const value = (env.CORS_ORIGINS ?? '').trim();
  if (value === '' || value === '*') {
    return { enabled: true, origins: '*' };
  }
  if (value === 'off') {
    return { enabled: false, origins: [] };
  }
  return { enabled: true, origins: value.split(',').map(entry => origin(entry.trim())) };
}
