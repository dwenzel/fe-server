/**
 * The API key of the backend API. There is no built-in key: outside the test environment
 * (NODE_ENV=test) the server does not start without API_KEY.
 */

/**
 * The configured key, or null when none is set.
 * @param {Object} env - process.env or a copy
 * @returns {string|null}
 */
export function apiKeyFrom(env) {
  const key = env.API_KEY;
  return typeof key === 'string' && key.trim() !== '' ? key : null;
}

/**
 * Why the server cannot start with these settings, or null when it can.
 * @param {Object} env - process.env or a copy
 * @returns {string|null}
 */
export function apiKeyProblem(env) {
  if (apiKeyFrom(env) !== null || env.NODE_ENV === 'test') {
    return null;
  }
  return 'API_KEY: is required; set a secret key for the backend API (there is no built-in key)';
}
