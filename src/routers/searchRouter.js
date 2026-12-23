/**
 * The public search query: GET /api/v1/search
 *
 *   q        the search text (required)
 *   locale   search in one locale (and in documents without one); default all locales
 *   type     only hits of this type; may be repeated
 *   section  only hits below this section start page (its id)
 *   <name>   a filter the active set's search section names, e.g. category=technik
 *   page     the page of hits, from 1 (default 1)
 *   size     hits per page (default 10, at most SEARCH_MAX_PAGE_SIZE)
 *
 * The answer: { query, total, page, size, hits, counts }; see search-engine.js for hits and counts.
 * Answers are never cached. While search is off, or when the engine fails, the answer is 503
 * without detail; the reason is logged.
 */
import { Router } from 'express';
import { canonicalLocale } from '../services/content/locales.js';
import { SearchUnavailable } from '../services/search/engines/search-engine.js';

export const DEFAULT_PAGE_SIZE = 10;
const LARGEST_PAGE = 10000;
const KNOWN = ['q', 'locale', 'type', 'section', 'page', 'size'];

/** A rejected query; the message names the parameter. */
export class SearchQueryError extends Error {
  constructor(message) {
    super(message);
    this.name = 'SearchQueryError';
  }
}

function positiveWholeNumber(name, value, fallback, largest) {
  if (value === undefined || value === '') {
    return fallback;
  }
  if (typeof value !== 'string' || !/^[0-9]+$/.test(value) || Number(value) === 0) {
    throw new SearchQueryError(`${name} must be a positive whole number`);
  }
  const number = Number(value);
  if (number > largest) {
    throw new SearchQueryError(`${name} must not be larger than ${largest}`);
  }
  return number;
}

/**
 * Checks the parameters of a search and turns them into a request for the engine.
 * @param {Object} query - the parsed query string
 * @param {Object} options
 * @param {{ maxQueryLength: number, maxPageSize: number }} options.settings
 * @param {Array<string>} options.filterNames - the filters of the active search section
 * @param {boolean} [options.requireText] - whether q is required (default true)
 * @returns {{ text: string, locale?: string, types?: string[], section?: string, filters: Object, page: number, size: number }}
 * @throws {SearchQueryError}
 */
export function parseSearchQuery(query, { settings, filterNames, requireText = true }) {
  const unknown = Object.keys(query).filter(name => !KNOWN.includes(name) && !filterNames.includes(name));
  if (unknown.length) {
    throw new SearchQueryError(`unknown parameter ${unknown[0]}${filterNames.length ? `; filters are ${filterNames.join(', ')}` : ''}`);
  }
  const text = value => {
    if (typeof value !== 'string') {
      return null;
    }
    return value;
  };
  const single = name => {
    const value = query[name];
    if (value === undefined) {
      return undefined;
    }
    if (text(value) === null) {
      throw new SearchQueryError(`${name} must be given once, as text`);
    }
    if (value.length > settings.maxQueryLength) {
      throw new SearchQueryError(`${name} must not be longer than ${settings.maxQueryLength} characters`);
    }
    return value;
  };
  const request = { filters: {} };
  const q = single('q');
  if (q === undefined || q.trim() === '') {
    if (requireText) {
      throw new SearchQueryError('q (the search text) is required');
    }
  } else {
    request.text = q.trim();
  }
  const locale = single('locale');
  if (locale !== undefined && locale !== '') {
    request.locale = canonicalLocale(locale);
    if (!request.locale) {
      throw new SearchQueryError(`locale "${locale}" is not a locale`);
    }
  }
  if (query.type !== undefined) {
    const types = Array.isArray(query.type) ? query.type : [query.type];
    if (types.some(type => typeof type !== 'string')) {
      throw new SearchQueryError('type must be text');
    }
    if (types.some(type => type.length > settings.maxQueryLength)) {
      throw new SearchQueryError(`type must not be longer than ${settings.maxQueryLength} characters`);
    }
    const named = types.filter(type => type !== '');
    if (named.length) {
      request.types = [...new Set(named)];
    }
  }
  const section = single('section');
  if (section) {
    request.section = section;
  }
  for (const name of filterNames) {
    const value = single(name);
    if (value) {
      request.filters[name] = value;
    }
  }
  request.page = positiveWholeNumber('page', query.page, 1, LARGEST_PAGE);
  request.size = positiveWholeNumber('size', query.size, Math.min(DEFAULT_PAGE_SIZE, settings.maxPageSize), settings.maxPageSize);
  return request;
}

/**
 * @param {import('../services/search/search-service.js').SearchService} search
 * @param {Object} logger
 * @returns {Router}
 */
export function createSearchRouter(search, logger) {
  const router = Router();
  router.get('/', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!search.isActive()) {
      return res.status(503).json({ error: 'Search is unavailable' });
    }
    let request;
    try {
      request = parseSearchQuery(req.query, { settings: search.settings, filterNames: search.section.filters || [] });
    } catch (error) {
      if (error instanceof SearchQueryError) {
        return res.status(400).json({ error: error.message });
      }
      throw error;
    }
    try {
      const answer = await search.query(request);
      res.status(200).json({
        query: { q: request.text, locale: request.locale ?? null, type: request.types ?? [], section: request.section ?? null, filters: request.filters },
        total: answer.total,
        page: request.page,
        size: request.size,
        hits: answer.hits,
        counts: answer.counts
      });
    } catch (error) {
      logger.warn(`Search: a query failed: ${error instanceof SearchUnavailable ? error.message : error.stack}`);
      res.status(503).json({ error: 'Search is unavailable' });
    }
  });
  return router;
}
