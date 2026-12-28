/**
 * Unit tests for the views router and the cache key of view answers
 */
import express from 'express';
import request from 'supertest';
import { describe, test, expect, beforeEach, jest } from '@jest/globals';
import { createViewsRouter } from '../../../src/routers/viewsRouter.js';
import { ViewRequestError } from '../../../src/services/views/views.js';
import { createPageCacheMiddleware, viewKeyOf } from '../../../src/middleware/pageCache.js';
import { PageCache } from '../../../src/services/cache/page-cache.js';
import { MemoryCacheBackend } from '../../../src/services/cache/memory-backend.js';
import { record } from '../../../src/services/cache/dependencies.js';

jest.mock('../../../src/services/logger.js', () => ({ __esModule: true, default: { info() {}, warn() {}, error() {}, debug() {} } }));

/** A stand-in for the views of a set: knows "media", records its calls, reads the tag types:article. */
function stubViews(answer = async () => ({ entries: [] }), lifetime = undefined) {
  const calls = [];
  return {
    calls,
    has: name => name === 'media',
    lifetimeOf: () => lifetime,
    answer: async (name, params) => {
      calls.push({ name, query: params.toString() });
      record('pages:article');
      return answer(name, params);
    }
  };
}

const appWith = (views, pageCache = null, logger = null) => {
  const app = express();
  app.use('/views', createPageCacheMiddleware(pageCache, null, undefined, null, { keyOf: viewKeyOf }), createViewsRouter(views, logger));
  return app;
};

describe('Views router', () => {
  test('answers a declared view as JSON, with the query of the request', async () => {
    const views = stubViews(async () => ({ data: [1], numFound: 1 }));
    const response = await request(appWith(views)).get('/views/media?selection=301&siteId=1');
    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toMatch(/^application\/json/);
    expect(response.body).toEqual({ data: [1], numFound: 1 });
    expect(views.calls).toEqual([{ name: 'media', query: 'selection=301&siteId=1' }]);
  });

  test('marks the answer with the lifetime the view declares', async () => {
    const app = express();
    let marked;
    app.use('/views', createViewsRouter(stubViews(undefined, 3600)));
    const probe = express();
    probe.use((req, res, next) => {
      const send = res.send.bind(res);
      res.send = (body) => { marked = res.locals.pageLifetime; return send(body); };
      next();
    });
    probe.use(app);

    await request(probe).get('/views/media');
    expect(marked).toBe(3600);
  });

  test('answers HEAD without body', async () => {
    const response = await request(appWith(stubViews())).head('/views/media');
    expect(response.status).toBe(200);
    expect(response.text).toBeUndefined();
  });

  test('answers 404 for a view the set does not declare, and for /views itself', async () => {
    expect((await request(appWith(stubViews())).get('/views/unknown')).status).toBe(404);
    expect((await request(appWith(stubViews())).get('/views')).status).toBe(404);
    expect((await request(appWith(stubViews())).get('/views/media/more')).status).toBe(404);
  });

  test('answers 405 for other methods', async () => {
    const views = stubViews();
    const response = await request(appWith(views)).post('/views/media').send({});
    expect(response.status).toBe(405);
    expect(response.headers.allow).toBe('GET, HEAD');
    expect(views.calls).toEqual([]);
  });

  test('answers 400 with the violations of a request the view does not accept', async () => {
    const views = stubViews(async () => { throw new ViewRequestError([{ location: 'foo', message: 'unknown parameter "foo"' }]); });
    const response = await request(appWith(views)).get('/views/media?foo=1');
    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: 'Invalid view request', violations: [{ location: 'foo', message: 'unknown parameter "foo"' }] });
  });

  test('answers 500 and logs a failure', async () => {
    const logger = { error: jest.fn() };
    const views = stubViews(async () => { throw new Error('broken'); });
    const response = await request(appWith(views, null, logger)).get('/views/media');
    expect(response.status).toBe(500);
    expect(logger.error).toHaveBeenCalledWith('View media failed: broken');
  });
});

describe('View answers in the page cache', () => {
  let pageCache;
  beforeEach(() => {
    pageCache = new PageCache(new MemoryCacheBackend(1024 * 1024), { lifetime: 60 });
  });

  test('the key is the path and the query string in name order', () => {
    const key = url => viewKeyOf({ method: 'GET', originalUrl: url, baseUrl: '/views', path: url.slice(6).split('?')[0] });
    expect(key('/views/media?b=2&a=1')).toBe(key('/views/media?a=1&b=2'));
    expect(key('/views/media?a=1&b=2')).toBe('json:/views/media?a=1&b=2');
    expect(key('/views/media')).toBe('json:/views/media');
    expect(viewKeyOf({ method: 'POST', originalUrl: '/views/media', baseUrl: '/views', path: '/media' })).toBeNull();
  });

  test('the same parameters in another order are a hit; other parameters a miss', async () => {
    const views = stubViews(async () => ({ n: views.calls.length }));
    const app = appWith(views, pageCache);
    const first = await request(app).get('/views/media?b=2&a=1');
    const second = await request(app).get('/views/media?a=1&b=2');
    const other = await request(app).get('/views/media?a=1');
    expect(first.headers['x-cache']).toBe('MISS');
    expect(second.headers['x-cache']).toBe('HIT');
    expect(second.body).toEqual({ n: 1 });
    expect(other.headers['x-cache']).toBe('MISS');
    expect(views.calls).toHaveLength(2);
  });

  test('a write of a type the view read removes the answer; refused requests are not kept', async () => {
    const views = stubViews();
    const app = appWith(views, pageCache);
    await request(app).get('/views/media');
    await pageCache.invalidate({ all: false, tags: ['pages:article'] }, 'test');
    expect((await request(app).get('/views/media')).headers['x-cache']).toBe('MISS');
    await request(app).get('/views/unknown');
    expect((await request(app).get('/views/unknown')).headers['x-cache']).toBe('MISS');
  });
});
