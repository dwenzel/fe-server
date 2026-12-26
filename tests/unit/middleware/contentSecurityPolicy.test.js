/**
 * The Content Security Policy of HTML documents, alone and with the page cache.
 */
import express from 'express';
import http from 'http';
import request from 'supertest';
import { describe, test, expect, beforeEach, jest } from '@jest/globals';
import { createContentSecurityPolicy } from '../../../src/middleware/contentSecurityPolicy.js';
import { createPageCacheMiddleware, markPageResponse } from '../../../src/middleware/pageCache.js';
import { PageCache } from '../../../src/services/cache/page-cache.js';
import { MemoryCacheBackend } from '../../../src/services/cache/memory-backend.js';
import { record } from '../../../src/services/cache/dependencies.js';
import { hashSourceOf } from '../../../src/services/content-security-policy.js';

jest.mock('../../../src/services/logger.js', () => ({ __esModule: true, default: { info() {}, warn() {}, error() {}, debug() {} } }));

const ENFORCED = 'content-security-policy';
const REPORTED = 'content-security-policy-report-only';
const declared = { 'default-src': ['\'self\''], 'frame-src': ['https://video.example.org'] };

describe('Content Security Policy middleware', () => {
  let renders;
  let policy;
  let pageCache;

  /** An app with the policy in front, a page cache, and routes for pages, an error page, JSON and an own policy. */
  const appWith = (settings, cache = null) => {
    const csp = createContentSecurityPolicy(settings, () => policy);
    const app = express();
    app.use(csp.middleware);
    app.get('/own', (req, res) => res.set('Content-Security-Policy', 'default-src \'none\'').type('html').send('<script>x()</script>'));
    app.get('/data', (req, res) => res.json({ html: '<script>a()</script>' }));
    app.get('/missing', (req, res) => res.status(404).type('html').send('<p>not found</p><script>nf()</script>'));
    app.use('/', createPageCacheMiddleware(cache, null, { enabled: true, threshold: 0 }, csp), (req, res) => {
      renders += 1;
      record(`page:${req.path}`);
      markPageResponse(res);
      return res.status(200).type('html').send(`<p>${req.path}</p><script>var page = "${req.path}";</script>`);
    });
    return app;
  };

  beforeEach(() => {
    renders = 0;
    policy = declared;
    pageCache = new PageCache(new MemoryCacheBackend(1024 * 1024), { lifetime: 60 });
  });

  test('report-only by default header: the set\'s directives with the hash of the inline script', async () => {
    const res = await request(appWith({ mode: 'report-only', reportUri: null })).get('/about');
    expect(res.headers[ENFORCED]).toBeUndefined();
    expect(res.headers[REPORTED]).toBe(`default-src 'self'; frame-src https://video.example.org; script-src 'self' ${hashSourceOf('var page = "/about";')}`);
  });

  test('enforce sends Content-Security-Policy, with the report target', async () => {
    const res = await request(appWith({ mode: 'enforce', reportUri: 'https://reports.example.org/csp' })).get('/about');
    expect(res.headers[REPORTED]).toBeUndefined();
    expect(res.headers[ENFORCED]).toMatch(/^default-src 'self'; .*; report-uri https:\/\/reports\.example\.org\/csp$/);
  });

  test('off sends no policy', async () => {
    const res = await request(appWith({ mode: 'off', reportUri: null }, pageCache)).get('/about');
    expect(res.headers[ENFORCED]).toBeUndefined();
    expect(res.headers[REPORTED]).toBeUndefined();
  });

  test('no policy without a policy in the manifest, none with JSON, and a route\'s own policy stays', async () => {
    const app = appWith({ mode: 'enforce', reportUri: null });
    expect((await request(app).get('/data')).headers[ENFORCED]).toBeUndefined();
    expect((await request(app).get('/own')).headers[ENFORCED]).toBe('default-src \'none\'');
    policy = undefined;
    expect((await request(app).get('/about')).headers[ENFORCED]).toBeUndefined();
  });

  test('error pages carry the policy', async () => {
    const res = await request(appWith({ mode: 'enforce', reportUri: null })).get('/missing');
    expect(res.status).toBe(404);
    expect(res.headers[ENFORCED]).toContain(hashSourceOf('nf()'));
  });

  describe('with the page cache', () => {
    /** A GET with an encoding, raw, as in the page cache tests. */
    const get = (app, path, encoding) => new Promise((resolve, reject) => {
      const server = app.listen(0, '127.0.0.1', () => {
        http.get({ host: '127.0.0.1', port: server.address().port, path, headers: { Accept: 'text/html', 'Accept-Encoding': encoding } }, (res) => {
          res.resume();
          res.on('end', () => server.close(() => resolve(res.headers)));
        }).on('error', (error) => server.close(() => reject(error)));
      });
    });

    test('a hit and its compressed copy carry the policy of the render, without rendering', async () => {
      const app = appWith({ mode: 'enforce', reportUri: 'https://reports.example.org/csp' }, pageCache);
      const miss = await request(app).get('/about').set('Accept', 'text/html').set('Accept-Encoding', 'identity');
      const hit = await request(app).get('/about').set('Accept', 'text/html').set('Accept-Encoding', 'identity');
      const compressed = await get(app, '/about', 'br');

      expect(miss.headers['x-cache']).toBe('MISS');
      expect(hit.headers['x-cache']).toBe('HIT');
      expect(compressed['content-encoding']).toBe('br');
      expect(hit.headers[ENFORCED]).toBe(miss.headers[ENFORCED]);
      expect(compressed[ENFORCED]).toBe(miss.headers[ENFORCED]);
      expect(renders).toBe(1);
      expect((await pageCache.lookup(PageCache.key('html', '/about'))).policy).not.toContain('report-uri');
    });

    test('the mode is applied when sent: a page kept in report-only mode is enforced after a restart', async () => {
      await request(appWith({ mode: 'report-only', reportUri: null }, pageCache)).get('/about').set('Accept', 'text/html');
      const hit = await request(appWith({ mode: 'enforce', reportUri: null }, pageCache)).get('/about').set('Accept', 'text/html');
      expect(hit.headers['x-cache']).toBe('HIT');
      expect(hit.headers[ENFORCED]).toContain(hashSourceOf('var page = "/about";'));
      expect(hit.headers[REPORTED]).toBeUndefined();
    });

    test('an entry kept before policies existed gets its policy when sent', async () => {
      const key = PageCache.key('html', '/old');
      await pageCache.store(key, { body: '<script>old()</script>', contentType: 'text/html; charset=utf-8' }, pageCache.sequence, ['page:/old']);
      const entry = await pageCache.backend.get(key);
      delete entry.policy;
      const hit = await request(appWith({ mode: 'enforce', reportUri: null }, pageCache)).get('/old').set('Accept', 'text/html').set('Accept-Encoding', 'identity');
      expect(hit.headers['x-cache']).toBe('HIT');
      expect(hit.headers[ENFORCED]).toContain(hashSourceOf('old()'));
    });
  });
});
