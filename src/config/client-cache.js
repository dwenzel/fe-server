/**
 * Settings of the caching headers sent to browsers and other caches:
 *
 *   CLIENT_CACHE_PAGE_MAX_AGE     seconds for pages and views without a lifetime of their own,
 *                                 default 0, which sends no-cache
 *   CLIENT_CACHE_SHARED_MAX_AGE   seconds for shared caches (s-maxage) on pages and views, default none
 *   CLIENT_CACHE_ASSET_MAX_AGE    seconds for static files of the set addressed with the current set
 *                                 hash, default 31536000
 */

export const CLIENT_CACHE_DEFAULTS = { pageMaxAge: 0, sharedMaxAge: null, assetMaxAge: 31536000 };

/** The longest lifetime a page or view may declare, in seconds. */
export const MAX_LIFETIME = 31536000;

/**
 * Thrown when a client caching setting cannot be used; names the setting.
 */
export class ClientCacheConfigurationError extends Error {
  constructor(setting, message) {
    super(`${setting}: ${message}`);
    this.name = 'ClientCacheConfigurationError';
    this.setting = setting;
  }
}

const given = value => value !== undefined && value.trim() !== '';

function wholeNumber(setting, value, fallback) {
  if (!given(value)) {
    return fallback;
  }
  const text = value.trim();
  if (!/^[0-9]+$/.test(text)) {
    throw new ClientCacheConfigurationError(setting, `"${value}" is not a whole number of seconds`);
  }
  return Number(text);
}

/**
 * The client caching settings of an environment.
 * @param {Object} env - e.g. process.env
 * @returns {{ pageMaxAge: number, sharedMaxAge: number|null, assetMaxAge: number }} seconds
 * @throws {ClientCacheConfigurationError}
 */
export function clientCacheFrom(env) {
  return {
    pageMaxAge: wholeNumber('CLIENT_CACHE_PAGE_MAX_AGE', env.CLIENT_CACHE_PAGE_MAX_AGE, CLIENT_CACHE_DEFAULTS.pageMaxAge),
    sharedMaxAge: wholeNumber('CLIENT_CACHE_SHARED_MAX_AGE', env.CLIENT_CACHE_SHARED_MAX_AGE, CLIENT_CACHE_DEFAULTS.sharedMaxAge),
    assetMaxAge: wholeNumber('CLIENT_CACHE_ASSET_MAX_AGE', env.CLIENT_CACHE_ASSET_MAX_AGE, CLIENT_CACHE_DEFAULTS.assetMaxAge)
  };
}

/**
 * The Cache-Control value of a page or view answer.
 * @param {{ pageMaxAge: number, sharedMaxAge: number|null }} settings
 * @param {number} [lifetime] - the page's or view's own lifetime in seconds
 * @param {number} [limit] - seconds the answer may be kept at most, such as a record page's until
 *   its endpoint answer expires; it bounds max-age and s-maxage
 * @returns {string}
 */
export function pageCacheControl(settings, lifetime, limit) {
  const bounded = seconds => (Number.isInteger(limit) ? Math.min(seconds, limit) : seconds);
  const maxAge = bounded(Number.isInteger(lifetime) ? lifetime : settings.pageMaxAge);
  const parts = maxAge > 0 ? ['public', `max-age=${maxAge}`] : ['no-cache'];
  if (settings.sharedMaxAge !== null && settings.sharedMaxAge !== undefined) {
    parts.push(`s-maxage=${bounded(settings.sharedMaxAge)}`);
  }
  return parts.join(', ');
}

/**
 * The Cache-Control value of a static file of the set addressed with the current set hash.
 * @param {{ assetMaxAge: number }} settings
 * @returns {string}
 */
export function assetCacheControl(settings) {
  return `public, max-age=${settings.assetMaxAge}, immutable`;
}
