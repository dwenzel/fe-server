/**
 * The Solr search engine adapter: JSON updates and queries over HTTP, optionally with basic
 * authentication. The core must use the configset in docker/solr (its schema name is checked).
 *
 * - Documents are keyed by `id` (the document key). Text goes into fields per language, chosen from
 *   the document's locale: title_de/summary_de/text_de with German analysis, _en with English, and
 *   _general for any other locale and for documents without one. Stored values for hits are kept in
 *   plain stored fields (title and date as hit_title and hit_date, as extracted files bring their own
 *   title and date metadata, which goes to ignored_*); a document without locale is stored with the
 *   locale `-`.
 * - Queries use edismax with every term required. The text is escaped term by term and field
 *   queries are switched off (uf=-*), so input never becomes query syntax. Filters are term queries
 *   whose values Solr reads from separate request parameters (v=$name), never parsing them.
 * - Snippets come from the unified highlighter, marked with private characters and turned into
 *   escaped HTML. Counts per type and filter value come from facets, each without its own filter.
 * - Files are sent to the extracting request handler (Tika) with the document's fields as literals.
 */
import { readFile } from 'node:fs/promises';
import { SearchEngine, SearchUnavailable, MARK_START, MARK_END, snippetHtml } from './search-engine.js';

/** The name of the schema in docker/solr; the adapter reports a core with another schema. */
export const SCHEMA_NAME = 'fortlet-search-1';

/** Milliseconds a file may take to be extracted and indexed. */
export const EXTRACT_TIMEOUT = 60000;

/** Commit updates within this many milliseconds. */
const COMMIT_WITHIN = 1000;

const LANGUAGES = ['de', 'en', 'general'];
const NO_LOCALE = '-';

/** The text field language of a locale. */
export function languageOf(locale) {
  const language = typeof locale === 'string' ? locale.split('-')[0].toLowerCase() : '';
  return LANGUAGES.includes(language) && language !== 'general' ? language : 'general';
}

/** Characters with a meaning in the Lucene and edismax syntax. */
const SPECIAL = /[\\+\-!():^[\]"{}~*?|&/]/g;

/** A search text as edismax input: each term escaped, operators quoted; null if it has no terms. */
export function escapeQuery(text) {
  const terms = String(text || '').split(/\s+/)
    .filter(term => /[\p{L}\p{N}]/u.test(term))
    .map(term => (/^(AND|OR|NOT)$/.test(term) ? `"${term}"` : term.replace(SPECIAL, '\\$&')));
  return terms.length ? terms.join(' ') : null;
}

const fieldsFor = (prefix, locale) => (locale ? [languageOf(locale), 'general'] : LANGUAGES)
  .filter((language, index, all) => all.indexOf(language) === index)
  .map(language => `${prefix}_${language}`);

export class SolrSearchEngine extends SearchEngine {
  /**
   * @param {Object} options
   * @param {string} options.url - address of the core, e.g. http://solr:8983/solr/fortlet
   * @param {{ user: string, password: string }} [options.credentials]
   * @param {number} options.timeout - milliseconds per request
   * @param {Function} [options.fetch] - for tests
   */
  constructor({ url, credentials, timeout, fetch: fetchImplementation = globalThis.fetch }) {
    super();
    this.url = url.replace(/\/+$/, '');
    this.timeout = timeout;
    this.fetch = fetchImplementation;
    this.headers = credentials
      ? { authorization: `Basic ${Buffer.from(`${credentials.user}:${credentials.password}`).toString('base64')}` }
      : {};
  }

  features() {
    return { stemming: true, extraction: true, facets: true, highlighting: true };
  }

  /**
   * Sends a request to the core; answers the parsed JSON or throws SearchUnavailable naming the path
   * and the status, for the log.
   */
  async request(path, { method = 'GET', parameters, body, type = 'application/json', timeout = this.timeout } = {}) {
    const address = `${this.url}${path}${parameters ? `?${parameters}` : ''}`;
    let response;
    try {
      response = await this.fetch(address, {
        method,
        headers: { ...this.headers, ...(body !== undefined ? { 'content-type': type } : {}), accept: 'application/json' },
        body,
        signal: AbortSignal.timeout(timeout)
      });
    } catch (error) {
      throw new SearchUnavailable(`Solr ${path}: ${error.name === 'TimeoutError' ? `no answer within ${timeout} ms` : error.message}`);
    }
    const text = await response.text();
    if (!response.ok) {
      let message = text.slice(0, 300);
      try {
        message = JSON.parse(text).error.msg || message;
      } catch {
        // not JSON; keep the start of the text
      }
      throw new SearchUnavailable(`Solr ${path}: status ${response.status}: ${message}`);
    }
    try {
      return JSON.parse(text);
    } catch {
      throw new SearchUnavailable(`Solr ${path}: the answer is not JSON`);
    }
  }

  async health() {
    try {
      const { name } = await this.request('/schema/name');
      if (name !== SCHEMA_NAME) {
        return { ok: false, problem: `the core uses the schema "${name}", expected "${SCHEMA_NAME}" (see docker/solr)` };
      }
      return { ok: true };
    } catch (error) {
      return { ok: false, problem: error.message };
    }
  }

  /** The fields of a document as Solr stores them. */
  solrDocument(document) {
    const language = languageOf(document.locale);
    const solr = {
      id: document.key,
      kind: document.kind,
      doc_id: document.id,
      type: document.type,
      locale: document.locale || NO_LOCALE,
      hit_title: document.title || '',
      [`title_${language}`]: document.title || '',
      [`text_${language}`]: document.text || '',
      fields_json: JSON.stringify(document.fields || {})
    };
    for (const field of ['address', 'section', 'image']) {
      if (document[field] !== undefined && document[field] !== null) {
        solr[field] = document[field];
      }
    }
    if (document.date !== undefined && document.date !== null) {
      solr.hit_date = document.date;
    }
    if (document.summary) {
      solr.summary = document.summary;
      solr[`summary_${language}`] = document.summary;
    }
    if (document.referrers) {
      solr.referrers_json = JSON.stringify(document.referrers);
    }
    for (const [name, values] of Object.entries(document.filters || {})) {
      solr[`filter_${name}`] = values;
    }
    return solr;
  }

  async update(commands) {
    await this.request('/update', { method: 'POST', parameters: `commitWithin=${COMMIT_WITHIN}`, body: JSON.stringify(commands) });
  }

  async upsert(documents) {
    if (documents.length) {
      await this.update(documents.map(document => this.solrDocument(document)));
    }
  }

  async remove(keys) {
    if (keys.length) {
      await this.update({ delete: [...keys] });
    }
  }

  async removeAllExcept(keys) {
    const keep = new Set(keys);
    const stale = [];
    let cursor = '*';
    for (;;) {
      const parameters = new URLSearchParams({ q: '*:*', fl: 'id', sort: 'id asc', rows: '1000', cursorMark: cursor, wt: 'json' });
      const answer = await this.request('/select', { parameters: parameters.toString() });
      stale.push(...answer.response.docs.map(doc => doc.id).filter(id => !keep.has(id)));
      if (!answer.nextCursorMark || answer.nextCursorMark === cursor) {
        break;
      }
      cursor = answer.nextCursorMark;
    }
    for (let index = 0; index < stale.length; index += 1000) {
      await this.remove(stale.slice(index, index + 1000));
    }
  }

  /**
   * Sends a file to be extracted as the text of its document.
   * @param {{ path: string, type: string }} file - the stored file
   * @param {Object} document - the file's document
   */
  async extract(file, document) {
    const language = languageOf(document.locale);
    const parameters = new URLSearchParams({
      commitWithin: String(COMMIT_WITHIN),
      'fmap.content': `text_${language}`,
      uprefix: 'ignored_',
      lowernames: 'true',
      wt: 'json'
    });
    for (const [field, value] of Object.entries(this.solrDocument({ ...document, text: '' }))) {
      if (field === `text_${language}`) {
        continue;
      }
      for (const single of Array.isArray(value) ? value : [value]) {
        parameters.append(`literal.${field}`, String(single));
      }
    }
    await this.request('/update/extract', {
      method: 'POST',
      parameters: parameters.toString(),
      body: await readFile(file.path),
      type: file.type,
      timeout: EXTRACT_TIMEOUT
    });
  }

  /** The request parameters of a query. */
  queryParameters(request, text) {
    const textFields = fieldsFor('text', request.locale);
    const parameters = new URLSearchParams({
      q: text,
      defType: 'edismax',
      'q.op': 'AND',
      uf: '-*',
      qf: [...fieldsFor('title', request.locale).map(field => `${field}^10`), ...fieldsFor('summary', request.locale).map(field => `${field}^3`), ...textFields].join(' '),
      fl: 'id,kind,doc_id,type,address,hit_title,summary,hit_date,image,fields_json,referrers_json',
      start: String((request.page - 1) * request.size),
      rows: String(request.size),
      hl: 'true',
      'hl.method': 'unified',
      'hl.fl': [...textFields, ...fieldsFor('summary', request.locale)].join(' '),
      'hl.tag.pre': MARK_START,
      'hl.tag.post': MARK_END,
      'hl.snippets': '1',
      'hl.fragsize': '160',
      facet: 'true',
      'facet.mincount': '1',
      'facet.limit': '100',
      wt: 'json'
    });
    const values = [];
    const term = (field, value) => {
      values.push(value);
      parameters.set(`v${values.length}`, value);
      return `{!term f=${field} v=$v${values.length}}`;
    };
    const either = (tag, field, list) => {
      const names = list.map(value => {
        values.push(value);
        parameters.set(`v${values.length}`, `{!term f=${field} v=$w${values.length}}`);
        parameters.set(`w${values.length}`, value);
        return `should=$v${values.length}`;
      });
      return `{!bool tag=${tag} ${names.join(' ')}}`;
    };
    if (request.locale) {
      parameters.append('fq', either('locale', 'locale', [request.locale, NO_LOCALE]));
    }
    if (request.types && request.types.length) {
      parameters.append('fq', either('type', 'type', request.types));
    }
    if (request.section) {
      parameters.append('fq', term('section', request.section));
    }
    for (const [name, value] of Object.entries(request.filters || {})) {
      parameters.append('fq', `{!tag=${name}}${term(`filter_${name}`, value)}`);
    }
    parameters.append('facet.field', '{!ex=type}type');
    for (const name of request.filterNames || []) {
      parameters.append('facet.field', `{!ex=${name}}filter_${name}`);
    }
    return parameters;
  }

  async query(request) {
    const text = escapeQuery(request.text);
    if (text === null) {
      return { total: 0, hits: [], counts: {} };
    }
    const answer = await this.request('/select', { method: 'POST', body: this.queryParameters(request, text).toString(), type: 'application/x-www-form-urlencoded' });
    const highlighting = answer.highlighting || {};
    const pairs = list => {
      const counts = {};
      for (let index = 0; index + 1 < (list || []).length; index += 2) {
        counts[list[index]] = list[index + 1];
      }
      return counts;
    };
    const facetFields = (answer.facet_counts && answer.facet_counts.facet_fields) || {};
    const counts = { type: pairs(facetFields.type) };
    for (const name of request.filterNames || []) {
      counts[name] = pairs(facetFields[`filter_${name}`]);
    }
    return {
      total: answer.response.numFound,
      hits: answer.response.docs.map(doc => {
        const marked = Object.values(highlighting[doc.id] || {}).flat().find(Boolean);
        const hit = {
          kind: doc.kind,
          id: doc.doc_id,
          type: doc.type,
          address: doc.address ?? null,
          title: doc.hit_title || '',
          snippet: snippetHtml(marked || ''),
          fields: doc.fields_json ? JSON.parse(doc.fields_json) : {}
        };
        if (doc.summary !== undefined) {
          hit.summary = doc.summary;
        }
        if (doc.hit_date !== undefined) {
          hit.date = doc.hit_date;
        }
        if (doc.image !== undefined) {
          hit.image = doc.image;
        }
        if (doc.referrers_json) {
          hit.referrers = JSON.parse(doc.referrers_json);
        }
        return hit;
      }),
      counts
    };
  }
}

export default SolrSearchEngine;
