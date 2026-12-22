/**
 * Functional test for the page cache: pages are kept between requests, and every write, a set
 * activation, a 404 and a query string behave as without the cache.
 * The server under test runs with the example set and the cache on (the default).
 */
import request from 'supertest';
import { v4 as uuidv4 } from 'uuid';
import { describe, test, expect, beforeAll, afterAll } from '@jest/globals';
import { rootPage } from '../fixtures/test-pages.js';

const API_URL = process.env.API_URL || 'http://localhost:8080';
const API_KEY = process.env.API_KEY || 'test-api-key';

describe('Page cache', () => {
  const backend = (method, route) => request(API_URL)[method](`/api/v1/backend${route}`).set('X-Api-Key', API_KEY);
  const html = path => request(API_URL).get(path).set('Accept', 'text/html');
  const json = path => request(API_URL).get(path).set('Accept', 'application/json');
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
    section = await createPage({ id: uuidv4(), parent: rootPage.id, slug: `cache-${uuidv4()}`, name: 'Cache' });
  });

  afterAll(async () => {
    await backend('delete', '/shared/labels');
    for (const id of created) {
      await backend('delete', `/pages/${id}`);
    }
  });

  test('the second request is served from the cache with the same body', async () => {
    const page = await createPage({ id: uuidv4(), parent: section.id, slug: 'kept', name: 'Kept' });
    const path = `/${section.slug}/${page.slug}`;

    const first = await html(path);
    const second = await html(path);

    expect(first.status).toBe(200);
    expect([first.headers['x-cache'], second.headers['x-cache']]).toEqual(['MISS', 'HIT']);
    expect(second.text).toBe(first.text);
  });

  test('HTML and JSON are kept apart', async () => {
    const page = await createPage({ id: uuidv4(), parent: section.id, slug: 'formats', name: 'Formats' });
    const path = `/${section.slug}/${page.slug}`;
    await html(path);

    const first = await json(path);
    const second = await json(path);

    expect(first.headers['x-cache']).toBe('MISS');
    expect(second.headers['x-cache']).toBe('HIT');
    expect(second.body.id).toBe(page.id);
  });

  test('a replaced page is delivered at the next request', async () => {
    const page = await createPage({ id: uuidv4(), parent: section.id, slug: 'replaced', name: 'Before' });
    const path = `/${section.slug}/${page.slug}`;
    await json(path);
    expect((await json(path)).headers['x-cache']).toBe('HIT');

    expect((await backend('put', `/pages/${page.id}`).send({ ...page, name: 'After' })).status).toBe(200);
    const after = await json(path);

    expect(after.headers['x-cache']).toBe('MISS');
    expect(after.body.name).toBe('After');
  });

  test('a new page appears in a list of another page at the next request', async () => {
    const list = { pick: 'pages', type: 'list', below: section.id, order: [{ property: 'description', direction: 'desc' }] };
    const holder = await createPage({ id: uuidv4(), parent: section.id, slug: 'holder', slots: { main: [{ id: uuidv4(), type: 'collection', data: { selection: list } }] } });
    const path = `/${section.slug}/${holder.slug}`;
    const picked = async () => (await json(path)).body.slots.main[0].selected.selection.entries.map(entry => entry.id);
    const before = await picked();
    expect((await json(path)).headers['x-cache']).toBe('HIT');

    const newer = await createPage({ id: uuidv4(), parent: section.id, slug: 'newer', type: 'list', data: { description: '2099-01-01' } });

    expect(await picked()).toEqual([newer.id, ...before]);
  });

  test('a replaced shared document shows at the next request', async () => {
    const page = await createPage({ id: uuidv4(), parent: section.id, slug: 'shared', name: 'Shared' });
    const path = `/${section.slug}/${page.slug}`;
    const footerNote = async () => (await html(path)).text.match(/<span class="footer-note">([^<]*)<\/span>/)?.[1] ?? null;
    expect((await backend('put', '/shared/labels').send({ footerNote: 'First' })).status).toBeLessThan(300);
    expect(await footerNote()).toBe('First');
    expect((await html(path)).headers['x-cache']).toBe('HIT');

    expect((await backend('put', '/shared/labels').send({ footerNote: 'Second' })).status).toBe(200);

    expect(await footerNote()).toBe('Second');
  });

  test('an activation of the template set clears the cache', async () => {
    const page = await createPage({ id: uuidv4(), parent: section.id, slug: 'activation', name: 'Activation' });
    const path = `/${section.slug}/${page.slug}`;
    await html(path);
    expect((await html(path)).headers['x-cache']).toBe('HIT');

    expect((await backend('post', '/template-set/activate')).status).toBe(200);

    expect((await html(path)).headers['x-cache']).toBe('MISS');
  });

  test('a path without a page and a request with a query string are never served from the cache', async () => {
    for (let i = 0; i < 2; i += 1) {
      const missing = await html(`/${section.slug}/missing`);
      expect([missing.status, missing.headers['x-cache']]).toEqual([404, 'MISS']);
      expect((await html(`/${section.slug}?q=energy`)).headers['x-cache']).toBe('MISS');
    }
  });
});
