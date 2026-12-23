/**
 * The search data of a results page: a page of the type the search section names as `results`.
 *
 * Its templates (the page template, its items and the shell) receive `search`:
 *
 *   {
 *     q, filters, type, section,          the query as understood (q is '' without a query)
 *     locale,                             the page's locale, the one searched in
 *     hits, total, counts,                as from GET /api/v1/search
 *     page, size, pages,                  paging: the current page, hits per page, number of pages
 *     previous, next,                     page numbers, or null
 *     links: { previous, next }           the query strings of those pages (?q=…&page=2), encoded,
 *                                         keeping the other parameters; null where there is none
 *     problem,                            the message of a rejected query, or null
 *     unavailable                         true while search is off or the engine fails
 *   }
 *
 * Without `q` the page renders without hits. Parameters a results page does not know (such as
 * tracking parameters) are ignored, and the locale is always the page's own.
 */
import { parseSearchQuery, SearchQueryError } from '../../routers/searchRouter.js';

/**
 * @param {Object} options
 * @param {import('./search-service.js').SearchService} options.search
 * @param {Object|undefined} options.section - the search section of the active set's manifest
 * @param {Object} options.page - the delivered page
 * @param {Object} options.query - the parsed query string of the request
 * @param {Object} [options.logger]
 * @returns {Promise<Object|null>} the search data, or null when the page is not a results page
 */
export async function resultsDataFor({ search, section, page, query, logger = null }) {
  if (!section || !section.results || page.type !== section.results) {
    return null;
  }
  const filterNames = section.filters || [];
  const known = ['q', 'type', 'section', 'page', 'size', ...filterNames];
  const relevant = Object.fromEntries(Object.entries(query || {}).filter(([name]) => known.includes(name)));
  const data = {
    q: '', filters: {}, type: [], section: null, locale: page.locale ?? null,
    hits: [], total: 0, counts: {}, page: 1, size: 0, pages: 0, previous: null, next: null,
    links: { previous: null, next: null }, problem: null, unavailable: false
  };
  let request;
  try {
    request = parseSearchQuery(relevant, { settings: search.settings, filterNames, requireText: false });
  } catch (error) {
    if (error instanceof SearchQueryError) {
      return { ...data, problem: error.message };
    }
    throw error;
  }
  Object.assign(data, {
    q: request.text || '',
    filters: request.filters,
    type: request.types || [],
    section: request.section || null,
    page: request.page,
    size: request.size
  });
  if (!request.text) {
    return data;
  }
  if (!search.isActive()) {
    return { ...data, unavailable: true };
  }
  if (page.locale) {
    request.locale = page.locale;
  }
  try {
    const answer = await search.query(request);
    const pages = Math.ceil(answer.total / request.size);
    const previous = request.page > 1 ? Math.min(request.page - 1, Math.max(pages, 1)) : null;
    const next = request.page < pages ? request.page + 1 : null;
    return {
      ...data,
      hits: answer.hits,
      total: answer.total,
      counts: answer.counts,
      pages,
      previous,
      next,
      links: { previous: linkTo(relevant, previous), next: linkTo(relevant, next) }
    };
  } catch (error) {
    if (logger) {
      logger.warn(`Search: the query of a results page failed: ${error.message}`);
    }
    return { ...data, unavailable: true };
  }
}

/** The query string of another page of the same search; null for no page. */
function linkTo(parameters, page) {
  if (page === null) {
    return null;
  }
  const search = new URLSearchParams();
  for (const [name, value] of Object.entries(parameters)) {
    if (name !== 'page') {
      (Array.isArray(value) ? value : [value]).forEach(entry => search.append(name, String(entry)));
    }
  }
  if (page > 1) {
    search.set('page', String(page));
  }
  return `?${search.toString()}`;
}
