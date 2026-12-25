/**
 * Settings of the limit on failed authentication at the backend API (see middleware/auth.js)
 * and of the client address behind a reverse proxy:
 *
 *   AUTH_FAILURE_LIMIT    failures per address within the window that block it; 0 turns the
 *                         limit off; default 10
 *   AUTH_FAILURE_WINDOW   seconds of the window, and of the block that follows; default 60
 *   TRUST_PROXY           proxies trusted to name the client address in X-Forwarded-For: true,
 *                         false, a number of hops, or a comma-separated list of addresses, CIDR
 *                         ranges or the names loopback, linklocal, uniquelocal; default off
 */
import net from 'node:net';

export const AUTH_LIMIT_DEFAULTS = { limit: 10, window: 60 };

const PROXY_NAMES = new Set(['loopback', 'linklocal', 'uniquelocal']);

/**
 * Thrown when one of these settings cannot be used; names the setting.
 */
export class AuthLimitConfigurationError extends Error {
  constructor(setting, message) {
    super(`${setting}: ${message}`);
    this.name = 'AuthLimitConfigurationError';
    this.setting = setting;
  }
}

const given = value => value !== undefined && value.trim() !== '';

function wholeNumber(setting, value, fallback, min) {
  if (!given(value)) {
    return fallback;
  }
  const text = value.trim();
  if (!/^[0-9]+$/.test(text) || Number(text) < min) {
    throw new AuthLimitConfigurationError(setting, `"${value}" is not a whole number of ${min} or more`);
  }
  return Number(text);
}

/**
 * The limit settings of an environment.
 * @param {Object} env - e.g. process.env
 * @returns {{ limit: number, window: number }} limit 0 means off; window in seconds
 * @throws {AuthLimitConfigurationError}
 */
export function authLimitFrom(env) {
  return {
    limit: wholeNumber('AUTH_FAILURE_LIMIT', env.AUTH_FAILURE_LIMIT, AUTH_LIMIT_DEFAULTS.limit, 0),
    window: wholeNumber('AUTH_FAILURE_WINDOW', env.AUTH_FAILURE_WINDOW, AUTH_LIMIT_DEFAULTS.window, 1)
  };
}

function validProxyEntry(entry) {
  if (PROXY_NAMES.has(entry)) {
    return true;
  }
  const [address, prefix, ...rest] = entry.split('/');
  const family = net.isIP(address);
  if (!family || rest.length) {
    return false;
  }
  if (prefix === undefined) {
    return true;
  }
  return /^[0-9]+$/.test(prefix) && Number(prefix) <= (family === 4 ? 32 : 128);
}

/**
 * The value for Express's "trust proxy" setting.
 * @param {Object} env - e.g. process.env
 * @returns {boolean|number|string} false when not set
 * @throws {AuthLimitConfigurationError}
 */
export function trustProxyFrom(env) {
  if (!given(env.TRUST_PROXY)) {
    return false;
  }
  const value = env.TRUST_PROXY.trim();
  if (value === 'true' || value === 'false') {
    return value === 'true';
  }
  if (/^[0-9]+$/.test(value)) {
    return Number(value);
  }
  const entries = value.split(',').map(entry => entry.trim());
  const invalid = entries.find(entry => !validProxyEntry(entry));
  if (invalid !== undefined) {
    throw new AuthLimitConfigurationError('TRUST_PROXY',
      `"${invalid}" is not true, false, a number of hops, an address, a CIDR range or loopback, linklocal, uniquelocal`);
  }
  return entries.join(', ');
}
