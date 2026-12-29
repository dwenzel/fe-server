/**
 * Unit tests: caching headers of page and view answers and of the backend API
 */
import { describe, test, expect } from '@jest/globals';
import express from 'express';
import request from 'supertest';
import { createClientCacheMiddleware, noStore } from '../../../src/middleware/clientCache.js';
import { markPageResponse } from '../../../src/middleware/pageCache.js';
import { clientCacheFrom } from '../../../src/config/client-cache.js';

const appWith = (settings, route) => {
  const app = express();
  app.use(createClientCacheMiddleware(settings));
  app.get('/page', route);
  return app;
};

const defaults = clientCacheFrom({});

describe('createClientCacheMiddleware', () => {
  test('sends the lifetime of a delivered page', async () => {
    const response = await request(appWith(defaults, (req, res) => { markPageResponse(res, 86400); res.send('<p>page</p>'); })).get('/page');

    expect(response.headers['cache-control']).toBe('public, max-age=86400');
  });

  test('sends no-cache for a delivered page without lifetime, and the operator default when set', async () => {
    const route = (req, res) => { markPageResponse(res); res.json({ ok: true }); };

    expect((await request(appWith(defaults, route)).get('/page')).headers['cache-control']).toBe('no-cache');
    const settings = clientCacheFrom({ CLIENT_CACHE_PAGE_MAX_AGE: '60', CLIENT_CACHE_SHARED_MAX_AGE: '300' });
    expect((await request(appWith(settings, route)).get('/page')).headers['cache-control']).toBe('public, max-age=60, s-maxage=300');
  });

  test('sends the page header with the redirect of a redirect page, and none with another redirect', async () => {
    const redirectPage = (req, res) => { markPageResponse(res, 600, { redirect: true }); res.status(307).set('Location', '/jobs').send(); };
    const otherRedirect = (req, res) => { markPageResponse(res, 600); res.status(302).set('Location', '/jobs').send(); };

    expect((await request(appWith(defaults, redirectPage)).get('/page')).headers['cache-control']).toBe('public, max-age=600');
    expect((await request(appWith(defaults, otherRedirect)).get('/page')).headers['cache-control']).toBeUndefined();
  });

  test('answers a matching If-None-Match with 304 and keeps the header', async () => {
    const app = appWith(defaults, (req, res) => { markPageResponse(res, 600); res.send('<p>page</p>'); });
    const first = await request(app).get('/page');
    const second = await request(app).get('/page').set('If-None-Match', first.headers.etag);

    expect(second.status).toBe(304);
    expect(second.headers['cache-control']).toBe('public, max-age=600');
  });

  test('sends no-cache for client errors and no-store for server errors', async () => {
    expect((await request(appWith(defaults, (req, res) => res.status(404).send('gone'))).get('/page')).headers['cache-control']).toBe('no-cache');
    expect((await request(appWith(defaults, (req, res) => res.status(500).send('failed'))).get('/page')).headers['cache-control']).toBe('no-store');
  });

  test('leaves other answers and a header set by the route alone', async () => {
    expect((await request(appWith(defaults, (req, res) => res.send('other'))).get('/page')).headers['cache-control']).toBeUndefined();
    const own = await request(appWith(defaults, (req, res) => { markPageResponse(res, 60); res.set('Cache-Control', 'no-store').send('x'); })).get('/page');
    expect(own.headers['cache-control']).toBe('no-store');
  });
});

describe('noStore', () => {
  test('marks every answer as not to be kept', async () => {
    const app = express();
    app.use('/backend', noStore, (req, res) => res.json({ ok: true }));

    expect((await request(app).get('/backend/cache/status')).headers['cache-control']).toBe('no-store');
  });
});
