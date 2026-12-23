/**
 * Unit tests for the public search route and the backend search routes
 */
import express from 'express';
import request from 'supertest';
import { describe, test, expect, beforeEach, jest } from '@jest/globals';
import { createSearchRouter, parseSearchQuery, SearchQueryError } from '../../../src/routers/searchRouter.js';
import { createSearchBackendRouter } from '../../../src/routers/searchBackendRouter.js';
import { SearchUnavailable } from '../../../src/services/search/engines/search-engine.js';

const settings = { maxQueryLength: 20, maxPageSize: 30 };
const parse = (query, options = {}) => parseSearchQuery(query, { settings, filterNames: ['category'], ...options });

describe('Search query parameters', () => {
  test('takes text, locale, types, section, named filters and paging', () => {
    expect(parse({ q: ' heat pumps ', locale: 'de-de', type: ['article', 'news', 'article'], section: 'abc', category: 'technik', page: '2', size: '30' })).toEqual({
      text: 'heat pumps', locale: 'de-DE', types: ['article', 'news'], section: 'abc', filters: { category: 'technik' }, page: 2, size: 30
    });
  });

  test('defaults: all locales, every type, page 1 of 10 hits', () => {
    expect(parse({ q: 'heat' })).toEqual({ text: 'heat', filters: {}, page: 1, size: 10 });
    expect(parse({ q: 'heat', type: '', locale: '', category: '' })).toEqual({ text: 'heat', filters: {}, page: 1, size: 10 });
    expect(parseSearchQuery({ q: 'x' }, { settings: { maxQueryLength: 20, maxPageSize: 5 }, filterNames: [] }).size).toBe(5);
  });

  test.each([
    [{}, 'q (the search text) is required'],
    [{ q: '   ' }, 'q (the search text) is required'],
    [{ q: 'x'.repeat(21) }, 'q must not be longer than 20 characters'],
    [{ q: 'x', category: 'y'.repeat(21) }, 'category must not be longer than 20 characters'],
    [{ q: 'x', type: 't'.repeat(21) }, 'type must not be longer than 20 characters'],
    [{ q: 'x', size: '31' }, 'size must not be larger than 30'],
    [{ q: 'x', size: '0' }, 'size must be a positive whole number'],
    [{ q: 'x', page: '-1' }, 'page must be a positive whole number'],
    [{ q: 'x', page: '10001' }, 'page must not be larger than 10000'],
    [{ q: 'x', author: 'me' }, 'unknown parameter author; filters are category'],
    [{ q: ['a', 'b'] }, 'q must be given once, as text'],
    [{ q: 'x', locale: 'German' }, 'locale "German" is not a locale'],
    [{ q: 'x', type: [{}] }, 'type must be text']
  ])('rejects %j: %s', (query, message) => {
    expect(() => parse(query)).toThrow(new SearchQueryError(message));
  });

  test('the text may be left out where it is not required', () => {
    expect(parse({}, { requireText: false })).toEqual({ filters: {}, page: 1, size: 10 });
  });
});

describe('Search routes', () => {
  let search;
  let logger;
  let app;

  beforeEach(() => {
    search = {
      settings: { ...settings, maxPageSize: 50 },
      section: { filters: ['category'] },
      isActive: jest.fn(() => true),
      query: jest.fn(async () => ({ total: 1, hits: [{ kind: 'page', id: 'a', type: 'article', address: '/a', title: 'A', snippet: '<mark>heat</mark>', fields: {} }], counts: { type: { article: 1 } } })),
      status: jest.fn(async () => ({ engine: 'sqlite', active: true, pending: 0 })),
      rebuild: jest.fn(() => true)
    };
    logger = { warn: jest.fn() };
    app = express();
    app.use('/api/v1/search', createSearchRouter(search, logger));
    app.use('/api/v1/backend/search', createSearchBackendRouter(search));
  });

  test('answers the hits of a query, never cached', async () => {
    const response = await request(app).get('/api/v1/search?q=heat&locale=en-us&type=article&category=technik&size=5');

    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(search.query).toHaveBeenCalledWith({ text: 'heat', locale: 'en-US', types: ['article'], filters: { category: 'technik' }, page: 1, size: 5 });
    expect(response.body).toEqual({
      query: { q: 'heat', locale: 'en-US', type: ['article'], section: null, filters: { category: 'technik' } },
      total: 1,
      page: 1,
      size: 5,
      hits: [{ kind: 'page', id: 'a', type: 'article', address: '/a', title: 'A', snippet: '<mark>heat</mark>', fields: {} }],
      counts: { type: { article: 1 } }
    });
  });

  test('a rejected query answers 400 naming the problem', async () => {
    const response = await request(app).get('/api/v1/search?q=heat&size=51');

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: 'size must not be larger than 50' });
    expect(search.query).not.toHaveBeenCalled();
  });

  test('while search is off, or the engine fails, answers 503 without detail and logs the reason', async () => {
    search.isActive.mockReturnValue(false);
    const off = await request(app).get('/api/v1/search?q=heat');
    expect(off.status).toBe(503);
    expect(off.body).toEqual({ error: 'Search is unavailable' });
    expect(off.headers['cache-control']).toBe('no-store');

    search.isActive.mockReturnValue(true);
    search.query.mockRejectedValue(new SearchUnavailable('Solr /select: status 500: http://solr:8983/solr/fortlet is down'));
    const failed = await request(app).get('/api/v1/search?q=heat');
    expect(failed.status).toBe(503);
    expect(JSON.stringify(failed.body)).not.toMatch(/solr/i);
    expect(logger.warn).toHaveBeenCalledWith('Search: a query failed: Solr /select: status 500: http://solr:8983/solr/fortlet is down');
  });

  test('the backend routes need the API key; status reports, rebuild queues or answers 409 while search is off', async () => {
    expect((await request(app).get('/api/v1/backend/search/status')).status).toBe(401);
    expect((await request(app).post('/api/v1/backend/search/rebuild')).status).toBe(401);

    const key = process.env.API_KEY || 'test-api-key';
    const status = await request(app).get('/api/v1/backend/search/status').set('X-Api-Key', key);
    expect(status.status).toBe(200);
    expect(status.body).toEqual({ engine: 'sqlite', active: true, pending: 0 });

    const rebuild = await request(app).post('/api/v1/backend/search/rebuild').set('X-Api-Key', key);
    expect(rebuild.status).toBe(202);
    expect(rebuild.body).toEqual({ queued: 'all' });

    search.rebuild.mockReturnValue(false);
    const off = await request(app).post('/api/v1/backend/search/rebuild').set('X-Api-Key', key);
    expect(off.status).toBe(409);
  });
});
