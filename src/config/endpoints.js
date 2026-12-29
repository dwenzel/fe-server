/**
 * Endpoints of other systems the server forwards (see services/endpoints/endpoint-proxy.js):
 *
 *   ENDPOINTS=jobs=https://cms.example.org/?type=100,filters=https://cms.example.org/?type=200
 *     serves /endpoints/jobs and /endpoints/filters
 *   ENDPOINT_CACHE_LIFETIME   seconds an answer is used without asking the source, default 300
 *   ENDPOINT_STALE_LIMIT      seconds the last good answer is served when the source fails, default 86400
 *   ENDPOINT_TIMEOUT          seconds to wait for the source, default 10
 *   ENDPOINT_MAX_SIZE         megabytes an answer may have, default 5
 *
 * An entry is split at its first "=", so the address may carry a query. Addresses must not
 * contain commas.
 */

export const ENDPOINT_PREFIX = '/endpoints/';

export const ENDPOINT_DEFAULTS = { lifetime: 300, staleLimit: 86400, timeout: 10, maxSize: 5 };

/**
 * Thrown when an endpoint setting cannot be used; names the setting.
 */
export class EndpointsConfigurationError extends Error {
  constructor(setting, message) {
    super(`${setting}: ${message}`);
    this.name = 'EndpointsConfigurationError';
    this.setting = setting;
  }
}

/** Names of endpoints: lowercase letters, digits and single hyphens. */
export const ENDPOINT_NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const given = value => value !== undefined && value.trim() !== '';

function positiveWholeNumber(setting, value, fallback) {
  if (!given(value)) {
    return fallback;
  }
  const text = value.trim();
  if (!/^[0-9]+$/.test(text) || Number(text) === 0) {
    throw new EndpointsConfigurationError(setting, `"${value}" is not a positive whole number`);
  }
  return Number(text);
}

function endpointOf(entry) {
  const separator = entry.indexOf('=');
  if (separator === -1) {
    throw new EndpointsConfigurationError('ENDPOINTS', `the entry "${entry}" is not of the form name=address`);
  }
  const name = entry.slice(0, separator).trim();
  const address = entry.slice(separator + 1).trim();
  if (!ENDPOINT_NAME.test(name)) {
    throw new EndpointsConfigurationError('ENDPOINTS', `the name "${name}" may hold lowercase letters, digits and single hyphens only`);
  }
  let url;
  try {
    url = new URL(address);
  } catch {
    throw new EndpointsConfigurationError('ENDPOINTS', `the address "${address}" of the endpoint "${name}" is not an absolute address`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new EndpointsConfigurationError('ENDPOINTS', `the address "${address}" of the endpoint "${name}" must use http or https`);
  }
  if (url.hash) {
    throw new EndpointsConfigurationError('ENDPOINTS', `the address "${address}" of the endpoint "${name}" must not have a fragment`);
  }
  return { name, address: url.href };
}

/**
 * The endpoint settings of an environment.
 * @param {Object} env - e.g. process.env
 * @returns {{ endpoints: Map<string, string>, lifetime: number, staleLimit: number, timeout: number, maxSize: number }}
 *   endpoints by name; lifetime, staleLimit and timeout in milliseconds, maxSize in bytes
 * @throws {EndpointsConfigurationError}
 */
export function endpointsFrom(env) {
  const endpoints = new Map();
  if (given(env.ENDPOINTS)) {
    for (const entry of env.ENDPOINTS.split(',').map(part => part.trim()).filter(Boolean)) {
      const { name, address } = endpointOf(entry);
      if (endpoints.has(name)) {
        throw new EndpointsConfigurationError('ENDPOINTS', `the endpoint "${name}" is given twice`);
      }
      endpoints.set(name, address);
    }
  }
  return {
    endpoints,
    lifetime: positiveWholeNumber('ENDPOINT_CACHE_LIFETIME', env.ENDPOINT_CACHE_LIFETIME, ENDPOINT_DEFAULTS.lifetime) * 1000,
    staleLimit: positiveWholeNumber('ENDPOINT_STALE_LIMIT', env.ENDPOINT_STALE_LIMIT, ENDPOINT_DEFAULTS.staleLimit) * 1000,
    timeout: positiveWholeNumber('ENDPOINT_TIMEOUT', env.ENDPOINT_TIMEOUT, ENDPOINT_DEFAULTS.timeout) * 1000,
    maxSize: positiveWholeNumber('ENDPOINT_MAX_SIZE', env.ENDPOINT_MAX_SIZE, ENDPOINT_DEFAULTS.maxSize) * 1024 * 1024
  };
}
