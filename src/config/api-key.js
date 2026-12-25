/**
 * The API key of the backend API. There is no built-in key: outside the test environment
 * (NODE_ENV=test) the server does not start without API_KEY, or with one shorter than
 * MIN_API_KEY_LENGTH characters.
 */

/** Fewest characters of a key outside the test environment */
export const MIN_API_KEY_LENGTH = 32;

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
  if (env.NODE_ENV === 'test') {
    return null;
  }
  const key = apiKeyFrom(env);
  if (key === null) {
    return 'API_KEY: is required; set a secret key for the backend API (there is no built-in key)';
  }
  if (key.length < MIN_API_KEY_LENGTH) {
    return `API_KEY: must have at least ${MIN_API_KEY_LENGTH} characters, it has ${key.length}; generate one, for example with: openssl rand -hex 32`;
  }
  return null;
}
