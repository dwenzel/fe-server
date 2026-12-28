/**
 * Functional test for views: the JSON answers the example set declares under `views` in its
 * manifest (news, pages, news-filters), served at /views/<name>.
 * The server under test runs with the example set (TEMPLATE_SET=examples/example-set).
 */
import request from 'supertest';
import { v4 as uuidv4 } from 'uuid';
import { describe, test, expect, beforeAll, afterAll } from '@jest/globals';
import { rootPage } from '../fixtures/test-pages.js';

const API_URL = process.env.API_URL || 'http://localhost:8080';
const API_KEY = process.env.API_KEY || 'test-api-key';

const backend = (method, route) => request(API_URL)[method](`/api/v1/backend${route}`).set('X-Api-Key', API_KEY);
const view = path => request(API_URL).get(`/views/${path}`);

describe('Views', () => {
  // A category of its own keeps the answers independent of items other tests leave behind
  const category = `views-${uuidv4()}`;
  const news = (date, type = 'news') => ({ id: uuidv4(), type, data: { date, category, text: `news of ${date}` } });
  const items = [news('2026-01-01'), news('2026-03-01', 'news-press'), news('2026-02-01')];
  // Locales no other test uses, so the pages view lists only these pages
  const page = (locale, description) => ({
    id: uuidv4(), parent: rootPage.id, slug: `views-${uuidv4()}`, name: description, locale, type: 'default', data: { description }
  });
  const swedish = page('sv-FI', 'Svenska');
  const finnish = page('fi-FI', 'Suomi');

  beforeAll(async () => {
    if ((await backend('get', `/pages/${rootPage.id}`)).status === 404) {
      expect((await backend('post', '/pages').send(rootPage)).status).toBe(201);
    }
    for (const item of items) {
      expect((await backend('post', '/items').send(item)).status).toBe(201);
    }
    for (const entry of [swedish, finnish]) {
      expect((await backend('post', '/pages').send(entry)).status).toBe(201);
    }
    expect((await backend('put', '/shared/library').send({ settings: { pageSize: 10 }, filters: [{ id: 1, label: 'All' }] })).status).toBe(201);
    expect((await backend('put', '/shared/library?locale=sv-FI').send({ filters: [{ id: 1, label: 'Alla' }] })).status).toBe(201);
  });

  afterAll(async () => {
    for (const item of items) {
      await backend('delete', `/items/${item.id}`);
    }
    for (const entry of [swedish, finnish]) {
      await backend('delete', `/pages/${entry.id}`);
    }
    await backend('delete', '/shared/library');
    await backend('delete', '/shared/library?locale=sv-FI');
  });

  test('answers in the shape the view declares: entries, total and a part of a shared document', async () => {
    const response = await view(`news?category=${category}`);

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toMatch(/^application\/json/);
    expect(Object.keys(response.body).sort()).toEqual(['data', 'numFound', 'settings']);
    expect(response.body.numFound).toBe(3);
    expect(response.body.settings).toEqual({ pageSize: 10 });
    expect(response.body.data).toEqual([items[1], items[2], items[0]].map(item => ({ ...item.data, id: item.id, kind: item.type })));
  });

  test('maps the application\'s values to types, pages with offset and limit, ignores what it declares ignored', async () => {
    const press = await view(`news?category=${category}&kind=2&siteId=7`);
    expect(press.body.data.map(entry => entry.id)).toEqual([items[1].id]);

    const both = await view(`news?category=${category}&kind=1,2&start=1&rows=1`);
    expect(both.body.numFound).toBe(3);
    expect(both.body.data.map(entry => entry.id)).toEqual([items[2].id]);
  });

  test('answers 400 naming the parameter it does not accept', async () => {
    const unknown = await view('news?foo=1');
    expect(unknown.status).toBe(400);
    expect(unknown.body.violations).toEqual([{ location: 'foo', message: 'unknown parameter "foo"' }]);

    const outside = await view('news?kind=9');
    expect(outside.status).toBe(400);
    expect(outside.body.violations[0].location).toBe('kind');

    const tooMany = await view('news?rows=501');
    expect(tooMany.status).toBe(200);
    expect((await view('news?rows=2001')).status).toBe(400);
  });

  test('answers 404 for a view the set does not declare and 405 for writes', async () => {
    expect((await view('unknown')).status).toBe(404);
    expect((await request(API_URL).post('/views/news').send({})).status).toBe(405);
  });

  test('lists pages in the locale of the parameter and leaves out removed content', async () => {
    const response = await view('pages?locale=sv-FI');
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ entries: [{ href: `/${swedish.slug}`, description: 'Svenska' }] });

    const removed = page('sv-FI', 'Removed');
    expect((await backend('post', '/pages').send(removed)).status).toBe(201);
    expect((await view('pages?locale=sv-FI')).body.entries).toHaveLength(2);
    expect((await backend('delete', `/pages/${removed.id}`)).status).toBe(204);
    expect((await view('pages?locale=sv-FI')).body.entries.map(entry => entry.description)).toEqual(['Svenska']);
  });

  test('a view without selection answers with fixed values and parts of shared documents', async () => {
    const response = await view('news-filters');
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ version: 1, filters: [{ id: 1, label: 'All' }] });
    // The document of the locale, else the one without locale
    expect((await view('news-filters?locale=sv-FI')).body.filters).toEqual([{ id: 1, label: 'Alla' }]);
    expect((await view('news-filters?locale=fi-FI')).body.filters).toEqual([{ id: 1, label: 'All' }]);
  });

  test('a condition relative to the day: current entries by default, past ones with the parameter', async () => {
    const past = news('2000-01-01');
    const coming = news('2999-01-01');
    for (const item of [past, coming]) {
      expect((await backend('post', '/items').send(item)).status).toBe(201);
    }
    try {
      const current = await view(`news-archive?category=${category}`);
      expect(current.status).toBe(200);
      expect(current.body.entries).toEqual([{ id: coming.id, date: '2999-01-01' }]);
      const archived = await view(`news-archive?category=${category}&archive=1`);
      // news-press derives from news, so the picked type includes it
      expect(archived.body.entries.map(entry => entry.date)).toEqual(['2026-03-01', '2026-02-01', '2026-01-01', '2000-01-01']);
    } finally {
      for (const item of [past, coming]) {
        await backend('delete', `/items/${item.id}`);
      }
    }
  });

  test('a shared part chosen by a parameter, with its fallback', async () => {
    expect((await backend('put', '/shared/library?locale=fi-FI').send({ filters: [{ id: 1, label: 'Kaikki' }], sites: { 5: { filters: [{ id: 5, label: 'Site 5' }] } } })).status).toBe(201);
    try {
      expect((await view('news-filters?locale=fi-FI&siteId=5')).body.filters).toEqual([{ id: 5, label: 'Site 5' }]);
      expect((await view('news-filters?locale=fi-FI&siteId=6')).body.filters).toEqual([{ id: 1, label: 'Kaikki' }]);
      expect((await view('news-filters?locale=fi-FI')).body.filters).toEqual([{ id: 1, label: 'Kaikki' }]);
      const bad = await view('news-filters?siteId=a.b');
      expect(bad.status).toBe(400);
      expect(bad.body.violations).toEqual([{ location: 'siteId', message: 'siteId must be letters, digits, - or _' }]);
    } finally {
      await backend('delete', '/shared/library?locale=fi-FI');
    }
  });

  describe('in the page cache', () => {
    test('the same parameters in another order are served from the cache', async () => {
      const first = await view(`news?rows=2&category=${category}`);
      const second = await view(`news?category=${category}&rows=2`);
      expect(first.headers['x-cache']).toBe('MISS');
      expect(second.headers['x-cache']).toBe('HIT');
      expect(second.body).toEqual(first.body);
    });

    test('a write of a picked type removes the answer', async () => {
      await view(`news?category=${category}&rows=3`);
      expect((await view(`news?category=${category}&rows=3`)).headers['x-cache']).toBe('HIT');

      const added = news('2026-04-01');
      expect((await backend('post', '/items').send(added)).status).toBe(201);
      const after = await view(`news?category=${category}&rows=3`);
      await backend('delete', `/items/${added.id}`);

      expect(after.headers['x-cache']).toBe('MISS');
      expect(after.body.numFound).toBe(4);
      expect(after.body.data[0].id).toBe(added.id);
    });

    test('a write of a shared document the view read removes the answer', async () => {
      await view('news-filters');
      expect((await view('news-filters')).headers['x-cache']).toBe('HIT');

      expect((await backend('put', '/shared/library').send({ settings: { pageSize: 10 }, filters: [{ id: 2, label: 'Other' }] })).status).toBe(200);
      const after = await view('news-filters');

      expect(after.headers['x-cache']).toBe('MISS');
      expect(after.body.filters).toEqual([{ id: 2, label: 'Other' }]);
    });
  });
});
