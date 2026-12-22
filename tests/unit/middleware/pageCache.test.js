/**
 * Unit tests for the page cache middleware
 */
import express from 'express';
import request from 'supertest';
import { describe, test, expect, beforeEach, jest } from '@jest/globals';
import { createPageCacheMiddleware, markPageResponse } from '../../../src/middleware/pageCache.js';
import { PageCache } from '../../../src/services/cache/page-cache.js';
import { MemoryCacheBackend } from '../../../src/services/cache/memory-backend.js';

// The logger (used by content negotiation) is an ES module Jest loads only on recent Node versions
jest.mock('../../../src/services/logger.js', () => ({ __esModule: true, default: { info() {}, warn() {}, error() {}, debug() {} } }));

describe('Page cache middleware', () => {
  let renders;
  let pageCache;

  /** An app whose route renders pages, counting renders; /missing answers 404, /list is not marked. */
  const appWith = (cache) => {
    const app = express();
    app.post('/about', createPageCacheMiddleware(cache), (req, res) => res.status(200).send('posted'));
    app.use('/', createPageCacheMiddleware(cache), (req, res) => {
      renders += 1;
      if (req.path === '/missing') {
        return res.status(404).type('html').send('<p>not found</p>');
      }
      if (req.path === '/list') {
        return res.status(200).type('html').send(`<ul>${renders}</ul>`);
      }
      markPageResponse(res);
      if (req.get('Accept') === 'application/json') {
        return res.status(200).json({ path: req.path, render: renders });
      }
      return res.status(200).type('html').send(`<p>${req.path} ${renders}</p>`);
    });
    return app;
  };

  beforeEach(() => {
    renders = 0;
    pageCache = new PageCache(new MemoryCacheBackend(1024 * 1024), { lifetime: 60 });
  });

  test('the first request renders and is kept; the second is served from the cache', async () => {
    const app = appWith(pageCache);

    const first = await request(app).get('/about').set('Accept', 'text/html');
    const second = await request(app).get('/about').set('Accept', 'text/html');

    expect(first.headers['x-cache']).toBe('MISS');
    expect(second.headers['x-cache']).toBe('HIT');
    expect(second.text).toBe(first.text);
    expect(second.headers['content-type']).toBe(first.headers['content-type']);
    expect(renders).toBe(1);
  });

  test('HTML and JSON are kept apart', async () => {
    const app = appWith(pageCache);

    await request(app).get('/about').set('Accept', 'text/html');
    const json = await request(app).get('/about').set('Accept', 'application/json');
    const jsonAgain = await request(app).get('/about').set('Accept', 'application/json');

    expect(json.headers['x-cache']).toBe('MISS');
    expect(jsonAgain.headers['x-cache']).toBe('HIT');
    expect(jsonAgain.body).toEqual({ path: '/about', render: 2 });
    expect(jsonAgain.headers['content-type']).toMatch(/^application\/json/);
  });

  test('a HEAD request is answered from the cache', async () => {
    const app = appWith(pageCache);
    await request(app).get('/about').set('Accept', 'text/html');

    const head = await request(app).head('/about').set('Accept', 'text/html');

    expect(head.status).toBe(200);
    expect(head.headers['x-cache']).toBe('HIT');
    expect(renders).toBe(1);
  });

  test('requests with a query string, other methods, a 404 and an unmarked response are not kept', async () => {
    const app = appWith(pageCache);

    for (let i = 0; i < 2; i += 1) {
      expect((await request(app).get('/search?q=energy').set('Accept', 'text/html')).headers['x-cache']).toBe('MISS');
      expect((await request(app).get('/missing').set('Accept', 'text/html')).headers['x-cache']).toBe('MISS');
      expect((await request(app).get('/list').set('Accept', 'text/html')).headers['x-cache']).toBe('MISS');
    }
    expect((await request(app).post('/about')).headers['x-cache']).toBe('MISS');
    expect(renders).toBe(6);
  });

  test('a clear makes the next request render again', async () => {
    const app = appWith(pageCache);
    await request(app).get('/about').set('Accept', 'text/html');
    await pageCache.clear();

    const after = await request(app).get('/about').set('Accept', 'text/html');

    expect(after.headers['x-cache']).toBe('MISS');
    expect(renders).toBe(2);
  });

  test('without a cache (off) every request renders and is a miss', async () => {
    const app = appWith(null);

    const first = await request(app).get('/about').set('Accept', 'text/html');
    const second = await request(app).get('/about').set('Accept', 'text/html');

    expect([first.headers['x-cache'], second.headers['x-cache']]).toEqual(['MISS', 'MISS']);
    expect(renders).toBe(2);
  });
});
