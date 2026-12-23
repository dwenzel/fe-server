/**
 * Unit tests for the search data of results pages
 */
import { describe, test, expect, beforeEach, jest } from '@jest/globals';
import { resultsDataFor } from '../../../../src/services/search/results-page.js';
import { SearchUnavailable } from '../../../../src/services/search/engines/search-engine.js';

describe('Results page data', () => {
  const section = { results: 'search-results', filters: ['category'] };
  const page = { id: 'r', type: 'search-results', locale: 'de-DE' };
  let search;
  let logger;

  beforeEach(() => {
    search = {
      settings: { maxQueryLength: 200, maxPageSize: 50 },
      isActive: jest.fn(() => true),
      query: jest.fn(async () => ({ total: 23, hits: [{ id: 'a' }], counts: { type: { article: 23 } } }))
    };
    logger = { warn: jest.fn() };
  });

  const dataFor = (query, values = {}) => resultsDataFor({ search, section, page, query, logger, ...values });

  test('is none for a page of another type, or without a results type', async () => {
    expect(await dataFor({ q: 'x' }, { page: { ...page, type: 'default' } })).toBeNull();
    expect(await dataFor({ q: 'x' }, { section: { filters: [] } })).toBeNull();
    expect(await dataFor({ q: 'x' }, { section: undefined })).toBeNull();
  });

  test('queries in the page locale, ignoring a locale and unknown parameters in the address', async () => {
    const data = await dataFor({ q: ' wind ', locale: 'en', utm_source: 'mail', category: 'technik', page: '2', size: '10' });

    expect(search.query).toHaveBeenCalledWith({ text: 'wind', locale: 'de-DE', filters: { category: 'technik' }, page: 2, size: 10 });
    expect(data).toEqual({
      q: 'wind', filters: { category: 'technik' }, type: [], section: null, locale: 'de-DE',
      hits: [{ id: 'a' }], total: 23, counts: { type: { article: 23 } },
      page: 2, size: 10, pages: 3, previous: 1, next: 3,
      links: { previous: '?q=+wind+&category=technik&size=10', next: '?q=+wind+&category=technik&size=10&page=3' },
      problem: null, unavailable: false
    });
  });

  test('a page without a locale searches all locales', async () => {
    await dataFor({ q: 'wind' }, { page: { ...page, locale: undefined } });

    expect(search.query.mock.calls[0][0]).not.toHaveProperty('locale');
  });

  test('without a query: no hits, no engine call', async () => {
    const data = await dataFor({});

    expect(search.query).not.toHaveBeenCalled();
    expect(data).toMatchObject({ q: '', hits: [], total: 0, page: 1, size: 10, pages: 0, previous: null, next: null, unavailable: false });
  });

  test('a rejected query is reported as problem, without hits', async () => {
    const data = await dataFor({ q: 'wind', size: '500' });

    expect(search.query).not.toHaveBeenCalled();
    expect(data).toMatchObject({ q: '', hits: [], problem: 'size must not be larger than 50' });
  });

  test('while search is off or the engine fails, the result is empty and marked unavailable', async () => {
    search.isActive.mockReturnValue(false);
    expect(await dataFor({ q: 'wind' })).toMatchObject({ q: 'wind', hits: [], unavailable: true });

    search.isActive.mockReturnValue(true);
    search.query.mockRejectedValue(new SearchUnavailable('timeout'));
    expect(await dataFor({ q: 'wind' })).toMatchObject({ q: 'wind', hits: [], total: 0, unavailable: true });
    expect(logger.warn).toHaveBeenCalledWith('Search: the query of a results page failed: timeout');
  });

  test('a page beyond the last has a previous page within the results', async () => {
    const data = await dataFor({ q: 'wind', page: '9', size: '10' });

    expect(data).toMatchObject({ page: 9, pages: 3, previous: 3, next: null, links: { previous: '?q=wind&size=10&page=3', next: null } });
  });

  test('links encode the search text', async () => {
    const data = await dataFor({ q: 'heat & power?' });

    expect(data.links).toEqual({ previous: null, next: '?q=heat+%26+power%3F&page=2' });
  });
});
