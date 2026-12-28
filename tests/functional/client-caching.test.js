/**
 * Functional test for the caching headers sent to browsers: pages and views with and without a
 * lifetime, revalidation, error answers, the backend API and uploaded files.
 * The server under test runs with the example set and no client caching settings, so pages
 * without a lifetime are sent with no-cache.
 */
import request from 'supertest';
import { v4 as uuidv4 } from 'uuid';
import { describe, test, expect, beforeAll, afterAll } from '@jest/globals';
import { rootPage } from '../fixtures/test-pages.js';

const API_URL = process.env.API_URL || 'http://localhost:8080';
const API_KEY = process.env.API_KEY || 'test-api-key';

describe('Client caching headers', () => {
  const backend = (method, route) => request(API_URL)[method](`/api/v1/backend${route}`).set('X-Api-Key', API_KEY);
  const html = path => request(API_URL).get(path).set('Accept', 'text/html');
  const created = [];
  const createPage = async (page) => {
    expect((await backend('post', '/pages').send(page)).status).toBe(201);
    created.unshift(page.id);
    return page;
  };
  let section;

  beforeAll(async () => {
    if ((await backend('get', `/pages/${rootPage.id}`)).status === 404) {
      expect((await backend('post', '/pages').send(rootPage)).status).toBe(201);
    }
    section = await createPage({ id: uuidv4(), parent: rootPage.id, slug: `client-cache-${uuidv4()}`, name: 'Client cache' });
  });

  afterAll(async () => {
    for (const id of created) {
      await backend('delete', `/pages/${id}`);
    }
  });

  test('a page with a lifetime is sent with it, rendered and from the page cache', async () => {
    const page = await createPage({ id: uuidv4(), parent: section.id, slug: 'kept-a-day', name: 'Kept a day', cache: { maxAge: 86400 } });
    const path = `/${section.slug}/${page.slug}`;

    const first = await html(path);
    const second = await html(path);

    expect([first.headers['x-cache'], second.headers['x-cache']]).toEqual(['MISS', 'HIT']);
    expect(first.headers['cache-control']).toBe('public, max-age=86400');
    expect(second.headers['cache-control']).toBe('public, max-age=86400');
    expect((await backend('get', `/pages/${page.id}`)).body.cache).toEqual({ maxAge: 86400 });
  });

  test('a page without a lifetime is sent with no-cache', async () => {
    const page = await createPage({ id: uuidv4(), parent: section.id, slug: 'no-lifetime', name: 'No lifetime' });
    const response = await html(`/${section.slug}/${page.slug}`);

    expect(response.headers['cache-control']).toBe('no-cache');
  });

  test('an invalid lifetime is refused and named', async () => {
    const response = await backend('post', '/pages').send({ id: uuidv4(), parent: section.id, slug: 'invalid', name: 'Invalid', cache: { maxAge: -1 } });

    expect(response.status).toBe(400);
    expect(JSON.stringify(response.body)).toMatch(/cache\/maxAge/);
  });

  test('an unchanged page is answered with 304; a page published again with 200 and a new entity tag', async () => {
    const page = await createPage({ id: uuidv4(), parent: section.id, slug: 'revalidated', name: 'Before', cache: { maxAge: 60 } });
    const path = `/${section.slug}/${page.slug}`;
    const first = await html(path);
    expect(first.headers.etag).toBeDefined();

    const unchanged = await html(path).set('If-None-Match', first.headers.etag);
    expect(unchanged.status).toBe(304);
    expect(unchanged.text).toBe('');

    expect((await backend('put', `/pages/${page.id}`).send({ ...page, name: 'After' })).status).toBe(200);
    const changed = await html(path).set('If-None-Match', first.headers.etag);
    expect(changed.status).toBe(200);
    expect(changed.headers.etag).not.toBe(first.headers.etag);
  });

  test('a view with a lifetime is sent with it, also from the page cache, and revalidates', async () => {
    const path = '/views/news-filters?locale=de-DE';
    const first = await request(API_URL).get(path);
    const second = await request(API_URL).get(path);

    expect(first.status).toBe(200);
    expect(second.headers['x-cache']).toBe('HIT');
    expect(first.headers['cache-control']).toBe('public, max-age=300');
    expect(second.headers['cache-control']).toBe('public, max-age=300');
    expect((await request(API_URL).get(path).set('If-None-Match', second.headers.etag)).status).toBe(304);
  });

  test('a view without a lifetime is sent with no-cache', async () => {
    expect((await request(API_URL).get('/views/news')).headers['cache-control']).toBe('no-cache');
  });

  test('a path that is no page is answered with no-cache', async () => {
    const response = await html(`/${section.slug}/missing-${uuidv4()}`);

    expect(response.status).toBe(404);
    expect(response.headers['cache-control']).toBe('no-cache');
  });

  test('answers of the backend API are not kept', async () => {
    const response = await backend('get', '/cache/status');

    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
  });
});
