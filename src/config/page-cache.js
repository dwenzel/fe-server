/**
 * Settings of the page cache (see services/cache/page-cache.js):
 *
 *   PAGE_CACHE            memory (default) or off
 *   PAGE_CACHE_LIFETIME   seconds an entry is kept at most, default 86400; it ends at midnight at the latest
 *   PAGE_CACHE_MAX_SIZE   megabytes the memory backend keeps at most, default 256
 */

export const PAGE_CACHE_BACKENDS = ['memory', 'off'];

export const PAGE_CACHE_DEFAULTS = { backend: 'memory', lifetime: 86400, maxSize: 256 };

/**
 * Thrown when a page cache setting cannot be used; names the setting.
 */
export class PageCacheConfigurationError extends Error {
  constructor(setting, message) {
    super(`${setting}: ${message}`);
    this.name = 'PageCacheConfigurationError';
    this.setting = setting;
  }
}

const given = value => value !== undefined && value.trim() !== '';

function positiveWholeNumber(setting, value, fallback) {
  if (!given(value)) {
    return fallback;
  }
  const text = value.trim();
  if (!/^[0-9]+$/.test(text) || Number(text) === 0) {
    throw new PageCacheConfigurationError(setting, `"${value}" is not a positive whole number`);
  }
  return Number(text);
}

/**
 * The page cache settings of an environment.
 * @param {Object} env - e.g. process.env
 * @returns {{ backend: 'memory'|'off', lifetime: number, maxSize: number }} lifetime in seconds, maxSize in bytes
 * @throws {PageCacheConfigurationError}
 */
export function pageCacheFrom(env) {
  const backend = given(env.PAGE_CACHE) ? env.PAGE_CACHE.trim() : PAGE_CACHE_DEFAULTS.backend;
  if (!PAGE_CACHE_BACKENDS.includes(backend)) {
    throw new PageCacheConfigurationError('PAGE_CACHE', `unknown backend "${backend}"; use one of ${PAGE_CACHE_BACKENDS.join(', ')}`);
  }
  return {
    backend,
    lifetime: positiveWholeNumber('PAGE_CACHE_LIFETIME', env.PAGE_CACHE_LIFETIME, PAGE_CACHE_DEFAULTS.lifetime),
    maxSize: positiveWholeNumber('PAGE_CACHE_MAX_SIZE', env.PAGE_CACHE_MAX_SIZE, PAGE_CACHE_DEFAULTS.maxSize) * 1024 * 1024
  };
}
