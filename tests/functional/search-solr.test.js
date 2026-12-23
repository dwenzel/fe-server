/**
 * Functional test of the full text search against a real Solr, for CI.
 *
 * Runs only when SEARCH_SOLR_TEST_TARGET names the base address of a Solr with the fortlet
 * configset (e.g. http://localhost:8983); otherwise it is skipped. The server under test runs with
 * SEARCH_ENGINE=solr and SEARCH_SOLR_URL=http://localhost:<proxy port>/solr/fortlet: it reaches
 * Solr through a proxy this test runs, so the test can take the engine down and bring it back.
 * The proxy listens on SEARCH_SOLR_TEST_PROXY_PORT (default 18984).
 */
import http from 'http';
import request from 'supertest';
import { v4 as uuidv4 } from 'uuid';
import { describe, test, expect, beforeAll, afterAll } from '@jest/globals';
import { rootPage } from '../fixtures/test-pages.js';

const API_URL = process.env.API_URL || 'http://localhost:8080';
const API_KEY = process.env.API_KEY || 'test-api-key';
const TARGET = process.env.SEARCH_SOLR_TEST_TARGET;
const PROXY_PORT = Number(process.env.SEARCH_SOLR_TEST_PROXY_PORT || 18984);

const backend = (method, route) => request(API_URL)[method](`/api/v1/backend${route}`).set('X-Api-Key', API_KEY);
const search = query => request(API_URL).get('/api/v1/search').query(query);

/** Waits until a check holds, for at most 60 s: Solr makes documents visible within a second or two. */
async function eventually(check) {
  const until = Date.now() + 60000;
  for (;;) {
    const result = await check();
    if (result) {
      return result;
    }
    if (Date.now() > until) {
      throw new Error('the search index did not follow in time');
    }
    await new Promise(resolve => setTimeout(resolve, 500));
  }
}

/** A proxy in front of Solr that can be taken down: then it drops every connection. */
function startProxy() {
  const proxy = { down: false };
  proxy.server = http.createServer((req, res) => {
    if (proxy.down) {
      req.socket.destroy();
      return;
    }
    const upstream = http.request(new URL(req.url, TARGET), { method: req.method, headers: { ...req.headers, host: new URL(TARGET).host } }, answer => {
      res.writeHead(answer.statusCode, answer.headers);
      answer.pipe(res);
    });
    upstream.on('error', () => res.destroy());
    req.pipe(upstream);
  });
  return new Promise(resolve => proxy.server.listen(PROXY_PORT, '0.0.0.0', () => resolve(proxy)));
}

(TARGET ? describe : describe.skip)('Full text search with Solr', () => {
  const run = uuidv4().replace(/-/g, '');
  const word = `zx${run.slice(0, 10)}`;
  const created = [];
  let proxy;
  let german;

  const ids = async query => {
    const response = await search(query);
    return response.status === 200 ? response.body.hits.map(hit => hit.id).sort() : null;
  };
  const found = (query, expected) => eventually(async () => JSON.stringify(await ids(query)) === JSON.stringify([...expected].sort()));

  beforeAll(async () => {
    proxy = await startProxy();
    // The server may have tried Solr before the proxy listened: start again from a full rebuild
    expect((await backend('post', '/search/rebuild')).status).toBe(202);
    await eventually(async () => (await backend('get', '/search/status')).body.pending === 0);
    if ((await backend('get', `/pages/${rootPage.id}`)).status === 404) {
      expect((await backend('post', '/pages').send(rootPage)).status).toBe(201);
    }
    german = { id: uuidv4(), parent: rootPage.id, slug: `solr-${run}`, name: 'Deutsch', locale: 'de-DE', type: 'default' };
    expect((await backend('post', '/pages').send(german)).status).toBe(201);
    created.unshift(german.id);
  }, 90000);

  afterAll(async () => {
    proxy.down = false;
    for (const id of created) {
      await backend('delete', `/pages/${id}`);
    }
    await new Promise(resolve => proxy.server.close(resolve));
  });

  test('the status reports Solr with stemming and extraction', async () => {
    const response = await backend('get', '/search/status');

    expect(response.body).toMatchObject({ engine: 'solr', active: true, features: { stemming: true, extraction: true }, health: { ok: true } });
  });

  test('a published page is found, also by an inflected form; after its removal it is not', async () => {
    const page = { id: uuidv4(), parent: german.id, slug: 'waerme', name: 'Wärmepumpen', type: 'default', slots: { main: [{ id: uuidv4(), type: 'text', data: { text: `<p>Häuser heizen mit Wärmepumpen ${word}</p>` } }] } };
    expect((await backend('post', '/pages').send(page)).status).toBe(201);
    created.unshift(page.id);

    await found({ q: `Wärmepumpe ${word}`, locale: 'de-DE' }, [page.id]);
    await found({ q: `haus ${word}`, locale: 'de-DE' }, [page.id]);

    expect((await backend('delete', `/pages/${page.id}`)).status).toBe(204);
    created.shift();
    await found({ q: word }, []);
  }, 90000);

  test('while Solr is down, queries answer 503 and changes wait in the queue; they are sent when it is back', async () => {
    proxy.down = true;
    const page = { id: uuidv4(), parent: german.id, slug: 'wind', name: 'Windenergie', type: 'default', data: { description: `Wind ${word}` } };
    expect((await backend('post', '/pages').send(page)).status).toBe(201);
    created.unshift(page.id);

    expect((await search({ q: word })).status).toBe(503);
    const waiting = await eventually(async () => {
      const status = (await backend('get', '/search/status')).body;
      return status.lastError && status.pending > 0 ? status : null;
    });
    expect(waiting.health.ok).toBe(false);
    expect(JSON.stringify(waiting)).not.toContain(`localhost:${PROXY_PORT}`);

    proxy.down = false;
    await found({ q: word, locale: 'de-DE' }, [page.id]);
    expect((await backend('get', '/search/status')).body).toMatchObject({ pending: 0, lastError: null });
  }, 120000);
});
