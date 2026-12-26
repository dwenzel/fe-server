import fs from 'fs';
import path from 'path';
import request from 'supertest';
import * as YAML from 'js-yaml';
import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import { v4 as uuidv4 } from 'uuid';
import { describe, test, expect, beforeAll, afterAll } from '@jest/globals';

const API_URL = process.env.API_URL || 'http://localhost:8080';
const API_KEY = process.env.API_KEY || 'test-api-key';

const backend = {
  post: (path, body) => request(API_URL).post(`/api/v1/backend${path}`).set('X-Api-Key', API_KEY).send(body),
  delete: (path) => request(API_URL).delete(`/api/v1/backend${path}`).set('X-Api-Key', API_KEY)
};
const query = (path) => request(API_URL).get(`/api/v1/query${path}`);

/** Validators for the documented responses, compiled from spec/feServerAPI.yaml */
function responseValidators() {
  const spec = YAML.load(fs.readFileSync(path.join(process.cwd(), 'spec/feServerAPI.yaml'), 'utf8'));
  const ajv = new Ajv({ strict: false, allErrors: true });
  addFormats(ajv);
  ajv.addSchema({ components: spec.components }, 'openapi');
  const result = (entry) => ({
    allOf: [
      { $ref: 'openapi#/components/schemas/QueryResult' },
      { type: 'object', properties: { entries: { type: 'array', items: { $ref: `openapi#/components/schemas/${entry}` } } } }
    ]
  });
  return {
    items: ajv.compile(result('Item')),
    pages: ajv.compile(result('PageSummary')),
    error: ajv.compile({ $ref: 'openapi#/components/schemas/ValidationError' })
  };
}
const validate = responseValidators();

describe('Public query of items', () => {
  // A category of its own keeps this test independent of items other tests leave behind
  const category = `query-${uuidv4()}`;
  const news = (date, type = 'news', extra = {}) => ({ id: uuidv4(), type, data: { date, category, ...extra } });
  const items = [
    news('2026-01-01'),
    news('2026-03-01', 'news-press', { contact: 'press@example.org' }),
    news('2026-02-01'),
    { id: uuidv4(), type: 'news', data: { date: '2026-04-01', category: `${category}-other` } }
  ];

  beforeAll(async () => {
    for (const item of items) {
      expect((await backend.post('/items', item)).status).toBe(201);
    }
  });

  afterAll(async () => {
    for (const item of items) {
      await backend.delete(`/items/${item.id}`);
    }
  });

  test('returns matching items of the type and its derived types in order, with the total number of matches', async () => {
    const response = await query(`/items?type=news&eq.category=${category}&order=-date&limit=2`);

    expect(response.status).toBe(200);
    expect(response.body.total).toBe(3);
    expect(response.body.limit).toBe(2);
    expect(response.body.offset).toBe(0);
    expect(response.body.entries.map(item => item.id)).toEqual([items[1].id, items[2].id]);
    expect(response.body.entries[0]).toEqual({ ...items[1], slots: {} });
    expect(validate.items(response.body)).toBe(true);
  });

  test('filters by set and range and pages with offset', async () => {
    const response = await query(`/items?type=news&in.category=${category}&in.category=${category}-other&from.date=2026-02-01&to.date=2026-03-31&order=date&offset=1`);

    expect(response.body.total).toBe(2);
    expect(response.body.entries.map(item => item.id)).toEqual([items[1].id]);
  });

  test('answers an undefined type with 404', async () => {
    const response = await query('/items?type=blog');

    expect(response.status).toBe(404);
    expect(response.body.error).toBe('undefined item type "blog"');
  });

  test('answers a malformed query with 400 and lists the violations', async () => {
    const missing = await query('/items');
    const malformed = await query('/items?type=news&limit=1000&offset=-1&sort=date&eq.a=1&eq.a=2');

    expect(missing.status).toBe(400);
    expect(missing.body.violations).toEqual([{ location: 'type', message: 'type is required' }]);
    expect(malformed.status).toBe(400);
    expect(validate.error(malformed.body)).toBe(true);
    expect(malformed.body.violations).toEqual([
      { location: 'sort', message: 'unknown parameter "sort"' },
      { location: 'eq.a', message: 'eq.a may be given once' },
      { location: 'limit', message: 'limit must be at most 100' },
      { location: 'offset', message: 'offset must be a whole number' }
    ]);
  });

  test('does not offer embedded items', async () => {
    const pageId = uuidv4();
    const embedded = news('2026-05-01');
    expect((await backend.post('/pages', { id: pageId, slots: { main: [embedded] } })).status).toBe(201);

    const response = await query(`/items?type=news&eq.category=${category}`);

    expect(response.body.entries.map(item => item.id)).not.toContain(embedded.id);
    await backend.delete(`/pages/${pageId}`);
  });
});

describe('Public query of pages', () => {
  const section = { id: uuidv4(), slug: `section-${uuidv4()}` };
  const page = (slug, date, type = 'list') => ({ id: uuidv4(), parent: section.id, slug, type, data: { description: date }, metadata: { title: slug } });
  const pages = [page('one', '2026-01-01'), page('two', '2026-03-01'), page('three', '2026-02-01'), page('plain', '2026-04-01', 'default')];

  beforeAll(async () => {
    for (const entry of [section, ...pages]) {
      expect((await backend.post('/pages', entry)).status).toBe(201);
    }
  });

  afterAll(async () => {
    for (const entry of [...pages, section]) {
      await backend.delete(`/pages/${entry.id}`);
    }
  });

  test('returns pages of a type below a page, each with its path and without slots, and the total', async () => {
    const response = await query(`/pages?type=list&below=${section.id}&order=-description&limit=2`);

    expect(response.status).toBe(200);
    expect(response.body.total).toBe(3);
    expect(validate.pages(response.body)).toBe(true);
    expect(response.body.entries).toEqual([
      { id: pages[1].id, type: 'list', data: { description: '2026-03-01' }, metadata: { title: 'two' }, path: `/${section.slug}/two` },
      { id: pages[2].id, type: 'list', data: { description: '2026-02-01' }, metadata: { title: 'three' }, path: `/${section.slug}/three` }
    ]);
  });

  test('returns pages of several types in one ordering', async () => {
    const response = await query(`/pages?type=list,default&below=${section.id}&order=-description`);

    expect(response.status).toBe(200);
    expect(response.body.total).toBe(4);
    expect(response.body.entries.map(entry => entry.id)).toEqual([pages[3].id, pages[1].id, pages[2].id, pages[0].id]);
  });

  test('answers an undefined page type with 404, alone or in a list', async () => {
    expect((await query('/pages?type=news')).status).toBe(404);
    expect((await query('/pages?type=list,news')).status).toBe(404);
  });
});

describe('Public query of pages by locale', () => {
  const section = { id: uuidv4(), slug: `languages-${uuidv4()}` };
  const de = { id: uuidv4(), parent: section.id, slug: 'de', locale: 'de-DE' };
  const en = { id: uuidv4(), parent: section.id, slug: 'en', locale: 'en-US' };
  const page = (parent, slug, type, date) => ({ id: uuidv4(), parent: parent.id, slug, type, data: { description: date } });
  const deList = page(de, 'liste', 'list', '2026-01-01');
  const enList = page(en, 'list', 'list', '2026-02-01');
  const enPlain = page(en, 'plain', 'default', '2026-03-01');
  const all = [section, de, en, deList, enList, enPlain];

  beforeAll(async () => {
    for (const entry of all) {
      expect((await backend.post('/pages', entry)).status).toBe(201);
    }
  });

  afterAll(async () => {
    for (const entry of [...all].reverse()) {
      await backend.delete(`/pages/${entry.id}`);
    }
  });

  test('returns the pages of several types whose effective locale is the given one', async () => {
    const response = await query(`/pages?type=list,default&below=${section.id}&locale=en-us&order=-description`);

    expect(response.status).toBe(200);
    expect(response.body.total).toBe(3);
    expect(response.body.entries.map(entry => entry.id)).toEqual([enPlain.id, enList.id, en.id]);
    expect((await query(`/pages?type=list&below=${section.id}&locale=de-DE`)).body.entries.map(entry => entry.id)).toEqual([deList.id]);
  });

  test('answers a malformed locale with 400, and a locale for items as unknown parameter', async () => {
    const malformed = await query('/pages?type=list&locale=en_US');
    expect(malformed.status).toBe(400);
    expect(validate.error(malformed.body)).toBe(true);
    expect(malformed.body.violations.map(v => v.location)).toEqual(['locale']);
    expect((await query('/items?type=news&locale=en-US')).status).toBe(400);
  });
});
