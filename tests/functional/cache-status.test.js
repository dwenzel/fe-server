/**
 * Functional test for the backend cache status: the figures of the page cache follow what is
 * rendered and what a write removes. The server under test runs with the page cache on (the
 * default) and one endpoint configured. Other tests share the server, so the figures are compared
 * before and after, not with fixed numbers.
 */
import request from 'supertest';
import { v4 as uuidv4 } from 'uuid';
import { describe, test, expect, beforeAll, afterAll } from '@jest/globals';
import { rootPage } from '../fixtures/test-pages.js';

const API_URL = process.env.API_URL || 'http://localhost:8080';
const API_KEY = process.env.API_KEY || 'test-api-key';

describe('Cache status', () => {
  const backend = (method, route) => request(API_URL)[method](`/api/v1/backend${route}`).set('X-Api-Key', API_KEY);
  const status = async () => {
    const res = await backend('get', '/cache/status');
    expect(res.status).toBe(200);
    return res.body;
  };
  const created = [];

  beforeAll(async () => {
    if ((await backend('get', `/pages/${rootPage.id}`)).status === 404) {
      expect((await backend('post', '/pages').send(rootPage)).status).toBe(201);
    }
  });

  afterAll(async () => {
    for (const id of created) {
      await backend('delete', `/pages/${id}`);
    }
  });

  test('refuses a request without the API key', async () => {
    expect((await request(API_URL).get('/api/v1/backend/cache/status')).status).toBe(401);
  });

  test('gives the figures of both caches and the process memory', async () => {
    const body = await status();
    for (const cache of [body.page, body.endpoints]) {
      expect(cache).toEqual(expect.objectContaining({ backend: 'memory' }));
      for (const figure of ['entries', 'bytes', 'maxBytes', 'lifetime']) {
        expect(Number.isInteger(cache[figure])).toBe(true);
      }
    }
    expect(body.page.lifetime).toBe(86400);
    expect(body.endpoints.lifetime).toBe(1);
    for (const figure of ['rss', 'heapTotal', 'heapUsed', 'external']) {
      expect(Number.isInteger(body.memory[figure])).toBe(true);
    }
  });

  test('a rendered page raises the figures, and publishing it again clears it', async () => {
    const page = { id: uuidv4(), parent: rootPage.id, slug: `cache-status-${uuidv4()}`, name: 'Counted' };
    expect((await backend('post', '/pages').send(page)).status).toBe(201);
    created.push(page.id);

    const before = await status();
    expect((await request(API_URL).get(`/${page.slug}`).set('Accept', 'text/html')).headers['x-cache']).toBe('MISS');
    const rendered = await status();
    expect(rendered.page.entries).toBe(before.page.entries + 1);
    expect(rendered.page.bytes).toBeGreaterThan(before.page.bytes);

    expect((await backend('put', `/pages/${page.id}`).send({ ...page, name: 'Counted again' })).status).toBe(200);
    const written = await status();
    expect(written.page.writes).toBe(rendered.page.writes + 1);
    expect(written.page.lastWrite).toEqual(expect.objectContaining({ cause: expect.any(String), removed: expect.any(Number) }));
    expect(written.page.lastWrite.removed).toBeGreaterThanOrEqual(1);
    expect(written.page.entries).toBeLessThan(rendered.page.entries);
  });
});
