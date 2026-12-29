/**
 * Unit tests for the page cache middleware
 */
import express from 'express';
import http from 'http';
import request from 'supertest';
import zlib from 'zlib';
import { describe, test, expect, beforeEach, jest } from '@jest/globals';
import { createPageCacheMiddleware, markPageResponse } from '../../../src/middleware/pageCache.js';
import { PageCache } from '../../../src/services/cache/page-cache.js';
import { MemoryCacheBackend } from '../../../src/services/cache/memory-backend.js';
import { record } from '../../../src/services/cache/dependencies.js';

// The logger (used by content negotiation) is an ES module Jest loads only on recent Node versions
jest.mock('../../../src/services/logger.js', () => ({ __esModule: true, default: { info() {}, warn() {}, error() {}, debug() {} } }));

describe('Page cache middleware', () => {
  let renders;
  let pageCache;

  /**
   * An app whose route renders pages, counting renders; /missing answers 404, /list is not marked.
   * A page reads page:<path>, after a moment, and the tags in the query of a test (deps).
   */
  let reads;
  const appWith = (cache) => {
    const app = express();
    app.post('/about', createPageCacheMiddleware(cache), (req, res) => res.status(200).send('posted'));
    app.use('/', createPageCacheMiddleware(cache), async (req, res) => {
      renders += 1;
      await new Promise(resolve => setImmediate(resolve));
      record(`page:${req.path}`, ...(reads[req.path] || []));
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
    reads = {};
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

  test('a page is kept with what it read; a write removes it and keeps the others', async () => {
    const app = appWith(pageCache);
    reads['/news'] = ['items:news'];
    await request(app).get('/about');
    await request(app).get('/news');
    await request(app).get('/contact');

    await pageCache.invalidate({ all: false, tags: ['items:news', 'page:/about'] });

    expect((await request(app).get('/contact')).headers['x-cache']).toBe('HIT');
    expect((await request(app).get('/news')).headers['x-cache']).toBe('MISS');
    expect((await request(app).get('/about')).headers['x-cache']).toBe('MISS');
  });

  test('a write during rendering keeps out the pages that depend on it only', async () => {
    const app = appWith(pageCache);
    reads['/news'] = ['items:news'];
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    const slowApp = express();
    slowApp.use('/', createPageCacheMiddleware(pageCache), async (req, res) => {
      await gate;
      record(`page:${req.path}`, ...(req.path === '/slow-news' ? ['items:news'] : []));
      markPageResponse(res);
      res.status(200).type('html').send(`<p>${req.path}</p>`);
    });

    const dependent = request(slowApp).get('/slow-news').then();
    const independent = request(slowApp).get('/slow-other').then();
    await new Promise(resolve => setTimeout(resolve, 20));
    await pageCache.invalidate({ all: false, tags: ['items:news'] });
    release();
    await Promise.all([dependent, independent]);
    await new Promise(resolve => setTimeout(resolve, 5));

    expect(await pageCache.lookup(PageCache.key('html', '/slow-news'))).toBeUndefined();
    expect(await pageCache.lookup(PageCache.key('html', '/slow-other'))).toBeDefined();
    expect((await request(app).get('/slow-other')).headers['x-cache']).toBe('HIT');
  });

  test('the redirect of a redirect page is not kept', async () => {
    const app = express();
    app.use('/', createPageCacheMiddleware(pageCache), (req, res) => {
      record(`page:${req.path}`);
      markPageResponse(res, undefined, { redirect: true });
      res.status(307).set('Location', '/jobs').send();
    });
    await request(app).get('/careers');

    expect((await request(app).get('/careers')).headers['x-cache']).toBe('MISS');
  });

  test('a response that recorded no read is not kept', async () => {
    const app = express();
    app.use('/', createPageCacheMiddleware(pageCache), (req, res) => {
      markPageResponse(res);
      res.status(200).type('html').send('<p>nothing read</p>');
    });
    await request(app).get('/x');

    expect((await request(app).get('/x')).headers['x-cache']).toBe('MISS');
  });

  test('the lifetime of a page is kept with the entry and marked again on a hit', async () => {
    const app = express();
    const observed = [];
    app.use((req, res, next) => {
      const send = res.send.bind(res);
      res.send = (body) => {
        observed.push({ lifetime: res.locals.pageLifetime, cacheable: res.locals.pageCacheable });
        return send(body);
      };
      next();
    });
    app.use('/', createPageCacheMiddleware(pageCache), (req, res) => {
      record(`page:${req.path}`);
      markPageResponse(res, 600);
      res.status(200).type('html').send('<p>kept</p>');
    });

    await request(app).get('/about').set('Accept', 'text/html');
    const hit = await request(app).get('/about').set('Accept', 'text/html');

    expect((await pageCache.lookup(PageCache.key('html', '/about'))).lifetime).toBe(600);
    expect(hit.headers['x-cache']).toBe('HIT');
    expect(observed).toEqual([{ lifetime: 600, cacheable: true }, { lifetime: 600, cacheable: true }]);
  });

  test('a limit on keeping is stored with the entry and marked again, with the seconds left, on a hit', async () => {
    const app = express();
    const observed = [];
    app.use((req, res, next) => {
      const send = res.send.bind(res);
      res.send = (body) => {
        observed.push(res.locals.pageKeepFor);
        return send(body);
      };
      next();
    });
    app.use('/', createPageCacheMiddleware(pageCache), (req, res) => {
      record(`page:${req.path}`);
      markPageResponse(res, 600, { keepFor: req.path === '/gone' ? -5 : 30 });
      res.status(200).type('html').send('<p>kept</p>');
    });

    await request(app).get('/job').set('Accept', 'text/html');
    const hit = await request(app).get('/job').set('Accept', 'text/html');
    await request(app).get('/gone').set('Accept', 'text/html');

    expect(hit.headers['x-cache']).toBe('HIT');
    expect(observed[0]).toBe(30);
    expect(observed[1]).toBeLessThanOrEqual(30);
    // A negative limit counts as 0: nothing is kept
    expect(observed[2]).toBe(0);
    expect(await pageCache.lookup(PageCache.key('html', '/gone'))).toBeUndefined();
  });

  describe('compressed copies', () => {
    const long = `<p>${'Energy efficiency. '.repeat(200)}</p>`;
    const on = { enabled: true, threshold: 1024 };
    /** An app whose pages are long enough to be compressed, counting renders. */
    const compressingApp = (cache, compression) => {
      const app = express();
      app.use('/', createPageCacheMiddleware(cache, null, compression), (req, res) => {
        renders += 1;
        record(`page:${req.path}`);
        markPageResponse(res);
        return res.status(200).type('html').send(req.path === '/short' ? '<p>short</p>' : long);
      });
      return app;
    };
    /**
     * Requests with an encoding and keeps the raw bytes. Plain http rather than supertest, which
     * decodes gzip and, from 7.3 on, brotli by itself.
     */
    const get = (app, path, encoding) => new Promise((resolve, reject) => {
      const server = app.listen(0, '127.0.0.1', () => {
        http.get({ host: '127.0.0.1', port: server.address().port, path, headers: { Accept: 'text/html', 'Accept-Encoding': encoding } }, (res) => {
          const chunks = [];
          res.on('data', chunk => chunks.push(chunk));
          res.on('end', () => server.close(() => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) })));
        }).on('error', (error) => server.close(() => reject(error)));
      });
    });

    test('a hit is sent from a brotli copy, made once, with Vary and a weak entity tag', async () => {
      const compress = jest.spyOn(zlib, 'brotliCompress');
      const app = compressingApp(pageCache, on);
      const miss = await request(app).get('/about').set('Accept', 'text/html').set('Accept-Encoding', 'identity');

      const first = await get(app, '/about', 'gzip, deflate, br');
      const second = await get(app, '/about', 'gzip, deflate, br');

      for (const hit of [first, second]) {
        expect(hit.headers['x-cache']).toBe('HIT');
        expect(hit.headers['content-encoding']).toBe('br');
        expect(hit.headers.vary).toMatch(/Accept-Encoding/);
        expect(hit.headers['content-type']).toBe(miss.headers['content-type']);
        expect(hit.headers.etag).toBe(miss.headers.etag.startsWith('W/') ? miss.headers.etag : `W/${miss.headers.etag}`);
        expect(zlib.brotliDecompressSync(hit.body).toString()).toBe(long);
      }
      expect(compress).toHaveBeenCalledTimes(1);
      expect(renders).toBe(1);
      expect((await pageCache.lookup(PageCache.key('html', '/about'))).encoded.br).toBeDefined();
      compress.mockRestore();
    });

    test('gzip for clients that accept only gzip; conditional requests match the copy', async () => {
      const app = compressingApp(pageCache, on);
      await request(app).get('/about').set('Accept', 'text/html');

      const hit = await get(app, '/about', 'gzip');
      expect(hit.headers['content-encoding']).toBe('gzip');
      expect(zlib.gunzipSync(hit.body).toString()).toBe(long);

      const again = await request(app).get('/about').set('Accept', 'text/html').set('Accept-Encoding', 'gzip').set('If-None-Match', hit.headers.etag);
      expect(again.status).toBe(304);
    });

    test('uncompressed without an accepted encoding, below the threshold, for HEAD and when off', async () => {
      const app = compressingApp(pageCache, on);
      await request(app).get('/about').set('Accept', 'text/html');
      await request(app).get('/short').set('Accept', 'text/html');

      for (const response of [
        await get(app, '/about', 'identity'),
        await get(app, '/short', 'br'),
        await request(app).head('/about').set('Accept', 'text/html').set('Accept-Encoding', 'br')
      ]) {
        expect(response.headers['x-cache']).toBe('HIT');
        expect(response.headers['content-encoding']).toBeUndefined();
      }

      const off = compressingApp(pageCache, { enabled: false, threshold: 1024 });
      expect((await get(off, '/about', 'br')).headers['content-encoding']).toBeUndefined();
      expect((await pageCache.lookup(PageCache.key('html', '/about'))).encoded).toEqual({});
    });

    test('a failed compression sends the page uncompressed', async () => {
      const compress = jest.spyOn(zlib, 'brotliCompress').mockImplementation((body, options, callback) => callback(new Error('out of memory')));
      const app = compressingApp(pageCache, on);
      await request(app).get('/about').set('Accept', 'text/html');

      const hit = await get(app, '/about', 'br');

      expect(hit.headers['content-encoding']).toBeUndefined();
      expect(hit.body.toString()).toBe(long);
      compress.mockRestore();
    });
  });
});
