/**
 * Record pages: addresses below a page that name a record of a configured endpoint.
 *
 * A set declares them in its manifest, keyed by page type:
 *
 *   records:
 *     job-detail:
 *       endpoint: jobs        # a configured endpoint (ENDPOINTS)
 *       list: data            # dot path of the list of records in the answer; without it, the answer is the list
 *       key: id               # the field of a record that holds its key
 *       query: lang=de        # a fixed query string sent to the endpoint; optional
 *       segment: job          # a fixed address segment between the page and the record part; optional
 *       match: last           # whole | last | first: how the key is taken from the record part
 *       separator: '-'        # the separator of last and first
 *
 * An address `<page>/job/<name>-<key>` then resolves to the page and the record whose key field
 * equals `<key>`, compared as text.
 */
import { ENDPOINT_NAME } from '../../config/endpoints.js';

/** The longest record part of an address that is looked up. */
export const MAX_RECORD_PART = 200;

/** Characters a record part may hold. */
const RECORD_PART = /^[A-Za-z0-9._-]+$/;

/** Slugs of pages: letters, digits, hyphens and underscores (as the backend API accepts them). */
const SLUG = /^[a-z0-9_-]+$/i;

/** The ways a key is taken from the record part. */
export const MATCHES = ['whole', 'last', 'first'];

const OPTIONS = ['endpoint', 'key', 'list', 'query', 'segment', 'match', 'separator'];

const isText = value => typeof value === 'string' && value.trim() !== '';

/**
 * Checks the manifest entry `records` on its own: options and their values. Whether the keys are
 * page types of the set is checked with the types (checkRecordTypes).
 * @param {*} entry
 * @returns {Array<string>} problems
 */
export function checkRecordPages(entry) {
  const prefix = 'manifest entry "records"';
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
    return [`${prefix} must be an object keyed by page type`];
  }
  const problems = [];
  for (const [type, declaration] of Object.entries(entry)) {
    const at = `${prefix}: page type ${type}`;
    if (!declaration || typeof declaration !== 'object' || Array.isArray(declaration)) {
      problems.push(`${at} must be an object with endpoint and key`);
      continue;
    }
    for (const option of Object.keys(declaration).filter(option => !OPTIONS.includes(option))) {
      problems.push(`${at} has the unknown option "${option}"; known are ${OPTIONS.join(', ')}`);
    }
    if (declaration.endpoint === undefined) {
      problems.push(`${at} lacks endpoint`);
    } else if (typeof declaration.endpoint !== 'string' || !ENDPOINT_NAME.test(declaration.endpoint)) {
      problems.push(`${at}: endpoint must be the name of an endpoint (lowercase letters, digits and single hyphens)`);
    }
    if (declaration.key === undefined) {
      problems.push(`${at} lacks key`);
    } else if (!isText(declaration.key)) {
      problems.push(`${at}: key must be the name of a field`);
    }
    if (declaration.list !== undefined && !(isText(declaration.list) && declaration.list.split('.').every(isText))) {
      problems.push(`${at}: list must be a dot path, such as data or result.items`);
    }
    if (declaration.query !== undefined && !(typeof declaration.query === 'string' && !declaration.query.startsWith('?'))) {
      problems.push(`${at}: query must be a query string without "?"`);
    }
    if (declaration.segment !== undefined && !(typeof declaration.segment === 'string' && SLUG.test(declaration.segment))) {
      problems.push(`${at}: segment must be a slug (letters, digits, hyphens and underscores)`);
    }
    if (declaration.match !== undefined && !MATCHES.includes(declaration.match)) {
      problems.push(`${at}: match must be one of ${MATCHES.join(', ')}`);
    }
    if (declaration.separator !== undefined && !(typeof declaration.separator === 'string' && declaration.separator !== '')) {
      problems.push(`${at}: separator must be a non-empty string`);
    }
  }
  return problems;
}

/**
 * Checks that the keys of `records` are page types of the set.
 * @param {Object} entry - the manifest entry `records`
 * @param {Object} types - the set's TypeRegistry
 * @returns {Array<string>} problems
 */
export function checkRecordTypes(entry, types) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
    return [];
  }
  return Object.keys(entry)
    .filter(type => !types.has('page', type))
    .map(type => `manifest entry "records": ${type} is not a page type of the set`);
}

/**
 * The declarations of a valid manifest entry `records`, with defaults.
 * @param {Object} [entry]
 * @returns {Map<string, { type, endpoint, key, list: string[], query, segment, match, separator }>}
 */
export function recordPagesFrom(entry) {
  const declarations = new Map();
  for (const [type, declaration] of Object.entries(entry || {})) {
    declarations.set(type, {
      type,
      endpoint: declaration.endpoint,
      key: declaration.key,
      list: declaration.list ? declaration.list.split('.') : [],
      query: declaration.query || '',
      segment: declaration.segment || null,
      match: declaration.match || 'whole',
      separator: declaration.separator || '-'
    });
  }
  return declarations;
}

/**
 * The key named by the segments below a record page, or null when they do not have the declared
 * form: the declared segment, then exactly one record part within the limits that yields a key.
 * @param {Object} declaration - from recordPagesFrom()
 * @param {string[]} rest - the segments after the page's own
 * @returns {string|null}
 */
export function keyOf(declaration, rest) {
  const expected = declaration.segment ? 2 : 1;
  if (rest.length !== expected || (declaration.segment && rest[0] !== declaration.segment)) {
    return null;
  }
  const part = rest[expected - 1];
  if (part.length > MAX_RECORD_PART || !RECORD_PART.test(part)) {
    return null;
  }
  const { match, separator } = declaration;
  if (match === 'whole') {
    return part;
  }
  const at = match === 'last' ? part.lastIndexOf(separator) : part.indexOf(separator);
  if (at === -1) {
    return null;
  }
  const key = match === 'last' ? part.slice(at + separator.length) : part.slice(0, at);
  return key === '' ? null : key;
}

/**
 * The record pages of the active set: which page types are record pages, and the records their
 * addresses name, looked up in the kept answers of the endpoint proxy.
 */
export class RecordPages {
  /**
   * @param {Object} [entry] - the manifest entry `records` of the set
   * @param {Object} options
   * @param {Object} [options.proxy] - the EndpointProxy; without it no endpoint is configured
   * @param {Object} [options.logger]
   */
  constructor(entry, { proxy = null, logger = null } = {}) {
    this.declarations = recordPagesFrom(entry);
    this.proxy = proxy;
    this.logger = logger;
    // Per kept answer body: the records by key, per list path and key field; a replaced body
    // takes its index with it
    this.indexes = new WeakMap();
    for (const declaration of this.declarations.values()) {
      if (!this.configured(declaration)) {
        this.logger?.warn(`Record pages of type ${declaration.type}: the endpoint ${declaration.endpoint} is not configured; their record addresses answer 404`);
      }
    }
  }

  configured(declaration) {
    return Boolean(this.proxy && this.proxy.has(declaration.endpoint));
  }

  /** Whether pages of a type answer record addresses. */
  has(type) {
    const declaration = this.declarations.get(type);
    return Boolean(declaration && this.configured(declaration));
  }

  /**
   * The record that the segments below a page of a record page type name.
   * @param {string} type - the page's type
   * @param {string[]} rest - the segments after the page's own
   * @param {Object} [headers] - the request's headers, lower-case names
   * @returns {Promise<null|{ status: 502|504 }|{ record: Object, fresh: number }>} null when the
   *   address names no record; a status when the endpoint has no usable answer; else the record
   *   with `key`, and the milliseconds the endpoint answer stays within its lifetime
   */
  async find(type, rest, headers = {}) {
    const declaration = this.declarations.get(type);
    if (!declaration || !this.configured(declaration)) {
      return null;
    }
    const key = keyOf(declaration, rest);
    if (key === null) {
      return null;
    }
    const passed = { accept: 'application/json' };
    if (headers['accept-language'] !== undefined) {
      passed['accept-language'] = headers['accept-language'];
    }
    const answer = await this.proxy.answer(declaration.endpoint, declaration.query, passed);
    if (answer.status !== 200) {
      this.logger?.warn(`Record pages of type ${declaration.type}: the endpoint ${declaration.endpoint} answered ${answer.status}`);
      return { status: answer.status === 504 ? 504 : 502 };
    }
    const records = this.indexOf(declaration, answer.body);
    if (records === null) {
      return { status: 502 };
    }
    const record = records.get(key);
    return record ? { record: { ...record, key }, fresh: answer.fresh } : null;
  }

  /** The records of an answer body by key, built once per body; null if the answer has no list. */
  indexOf(declaration, body) {
    let byDeclaration = this.indexes.get(body);
    if (!byDeclaration) {
      byDeclaration = new Map();
      this.indexes.set(body, byDeclaration);
    }
    const id = `${declaration.list.join('.')}\u0000${declaration.key}`;
    if (!byDeclaration.has(id)) {
      byDeclaration.set(id, this.build(declaration, body));
    }
    return byDeclaration.get(id);
  }

  build(declaration, body) {
    const at = `Record pages of type ${declaration.type}: the answer of the endpoint ${declaration.endpoint}`;
    let list;
    try {
      list = declaration.list.reduce((value, name) => (value && typeof value === 'object' ? value[name] : undefined), JSON.parse(body.toString('utf8')));
    } catch (error) {
      this.logger?.warn(`${at} is not JSON: ${error.message}`);
      return null;
    }
    if (!Array.isArray(list)) {
      this.logger?.warn(`${at} has no list${declaration.list.length ? ` at ${declaration.list.join('.')}` : ''}`);
      return null;
    }
    const records = new Map();
    for (const record of list) {
      const value = record && typeof record === 'object' ? record[declaration.key] : undefined;
      if ((typeof value === 'string' || typeof value === 'number') && !records.has(String(value))) {
        records.set(String(value), record);
      }
    }
    return records;
  }
}
