/**
 * Settings of the full text search (see services/search):
 *
 *   SEARCH_ENGINE             off (default), solr or sqlite (the built-in engine in the content database)
 *   SEARCH_SOLR_URL           address of the Solr core, e.g. http://solr:8983/solr/fortlet (solr only, required)
 *   SEARCH_SOLR_USER          user for basic authentication at Solr (optional, together with the password)
 *   SEARCH_SOLR_PASSWORD      password for basic authentication at Solr
 *   SEARCH_TIMEOUT            milliseconds a request to the engine may take, default 2000
 *   SEARCH_MAX_QUERY_LENGTH   characters a search text or filter value may have, default 200
 *   SEARCH_MAX_PAGE_SIZE      hits a query may ask for per page, default 50
 *   SEARCH_BATCH_SIZE         index updates sent to the engine at once, default 50
 */

export const SEARCH_ENGINES = ['off', 'solr', 'sqlite'];

export const SEARCH_DEFAULTS = {
  engine: 'off',
  timeout: 2000,
  maxQueryLength: 200,
  maxPageSize: 50,
  batchSize: 50
};

/**
 * Thrown when a search setting cannot be used; names the setting.
 */
export class SearchConfigurationError extends Error {
  constructor(setting, message) {
    super(`${setting}: ${message}`);
    this.name = 'SearchConfigurationError';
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
    throw new SearchConfigurationError(setting, `"${value}" is not a positive whole number`);
  }
  return Number(text);
}

function solrAddress(value) {
  if (!given(value)) {
    throw new SearchConfigurationError('SEARCH_SOLR_URL', 'is required for the engine solr');
  }
  let url;
  try {
    url = new URL(value.trim());
  } catch {
    throw new SearchConfigurationError('SEARCH_SOLR_URL', 'is not an absolute address');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new SearchConfigurationError('SEARCH_SOLR_URL', 'must use http or https');
  }
  if (url.username || url.password) {
    throw new SearchConfigurationError('SEARCH_SOLR_URL', 'must not contain credentials; use SEARCH_SOLR_USER and SEARCH_SOLR_PASSWORD');
  }
  if (url.search || url.hash) {
    throw new SearchConfigurationError('SEARCH_SOLR_URL', 'must not contain a query or a fragment');
  }
  return url.href.replace(/\/+$/, '');
}

function solrCredentials(env) {
  const user = given(env.SEARCH_SOLR_USER) ? env.SEARCH_SOLR_USER.trim() : undefined;
  const password = given(env.SEARCH_SOLR_PASSWORD) ? env.SEARCH_SOLR_PASSWORD : undefined;
  if ((user === undefined) !== (password === undefined)) {
    throw new SearchConfigurationError(user === undefined ? 'SEARCH_SOLR_USER' : 'SEARCH_SOLR_PASSWORD',
      'is required when SEARCH_SOLR_USER or SEARCH_SOLR_PASSWORD is set');
  }
  return user === undefined ? undefined : { user, password };
}

/**
 * The search settings of an environment.
 * @param {Object} env - e.g. process.env
 * @returns {{ engine: 'off'|'solr'|'sqlite', solr?: { url: string, credentials?: { user: string, password: string } },
 *   timeout: number, maxQueryLength: number, maxPageSize: number, batchSize: number }}
 * @throws {SearchConfigurationError}
 */
export function searchFrom(env) {
  const engine = given(env.SEARCH_ENGINE) ? env.SEARCH_ENGINE.trim() : SEARCH_DEFAULTS.engine;
  if (!SEARCH_ENGINES.includes(engine)) {
    throw new SearchConfigurationError('SEARCH_ENGINE', `unknown engine "${engine}"; use one of ${SEARCH_ENGINES.join(', ')}`);
  }
  const settings = {
    engine,
    timeout: positiveWholeNumber('SEARCH_TIMEOUT', env.SEARCH_TIMEOUT, SEARCH_DEFAULTS.timeout),
    maxQueryLength: positiveWholeNumber('SEARCH_MAX_QUERY_LENGTH', env.SEARCH_MAX_QUERY_LENGTH, SEARCH_DEFAULTS.maxQueryLength),
    maxPageSize: positiveWholeNumber('SEARCH_MAX_PAGE_SIZE', env.SEARCH_MAX_PAGE_SIZE, SEARCH_DEFAULTS.maxPageSize),
    batchSize: positiveWholeNumber('SEARCH_BATCH_SIZE', env.SEARCH_BATCH_SIZE, SEARCH_DEFAULTS.batchSize)
  };
  if (engine === 'solr') {
    settings.solr = { url: solrAddress(env.SEARCH_SOLR_URL), credentials: solrCredentials(env) };
  }
  return settings;
}

/**
 * The settings in words, for the log and the status; never contains credentials.
 * @param {ReturnType<typeof searchFrom>} settings
 */
export function describeSearch(settings) {
  if (settings.engine === 'off') {
    return 'Search: off';
  }
  const where = settings.engine === 'solr'
    ? `solr at ${settings.solr.url}${settings.solr.credentials ? ' (with authentication)' : ''}`
    : 'sqlite (built-in)';
  return `Search: ${where}, timeout ${settings.timeout} ms, at most ${settings.maxPageSize} hits per page`;
}
