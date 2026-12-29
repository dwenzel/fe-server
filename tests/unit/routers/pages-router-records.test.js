/**
 * Unit tests: the pages router answers record addresses below record pages with the record page
 * and the record, and the failures of the record's source with 502 or 504
 */
import { v4 as uuidv4 } from 'uuid';
import { describe, test, expect, beforeEach, jest } from '@jest/globals';
import express from 'express';
import request from 'supertest';
import PagesMiddleware from '../../../src/middleware/pages.js';
import ItemsMiddleware from '../../../src/middleware/items.js';
import { ContentStore } from '../../../src/services/content/content-store.js';
import { prepareTemplateSet } from '../../../src/services/templates/template-set.js';
import { RecordPages } from '../../../src/services/records/record-pages.js';
import { createPagesRouter } from '../../../src/routers/pagesRouter.js';

// The server's logger writes files; the router imports it
jest.mock('../../../src/services/logger.js', () => ({ __esModule: true, default: { info() {}, warn() {}, error() {}, debug() {} } }));

const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn() };
const KEY = { 'X-Api-Key': process.env.API_KEY };
const prepared = prepareTemplateSet({ location: 'examples/example-set' });

describe('Pages router with record pages', () => {
  let app;
  let answer;
  let observed;
  const root = { id: uuidv4(), isRoot: true, slug: '', name: 'Home' };
  const ad = { id: uuidv4(), parent: root.id, slug: 'ad', name: 'Job ad' };
  const body = value => Buffer.from(JSON.stringify(value));

  beforeEach(async () => {
    const store = new ContentStore(prepared.types);
    const pages = new PagesMiddleware(logger, store);
    const items = new ItemsMiddleware(logger, store);
    answer = { status: 200, body: body({ data: [{ id: '7', title: 'Energy consultant' }] }), contentType: 'application/json', cache: 'HIT', fresh: 90500 };
    const proxy = { has: name => name === 'jobs', answer: async () => answer };
    const recordPages = new RecordPages({ default: { endpoint: 'jobs', list: 'data', key: 'id', segment: 'job', match: 'last' } }, { proxy, logger });
    // Renders the page's name and, at a record address, the record's title and key
    const documents = {
      menuDeclarations: {},
      page: (page, { shared }) => `<h1>${page.name}</h1>${shared.record ? `<p>${shared.record.title} ${shared.record.key}</p>` : ''}`,
      errorPage: () => null
    };
    observed = [];
    app = express();
    app.use(express.json());
    app.use('/api/v1/backend/pages', pages.getRouter());
    app.use((req, res, next) => {
      res.on('finish', () => observed.push({ keepFor: res.locals.pageKeepFor, cacheable: res.locals.pageCacheable }));
      next();
    });
    app.use(createPagesRouter(pages, items, null, null, prepared.types, documents, null, null, null, recordPages));
    await request(app).post('/api/v1/backend/pages').set(KEY).send(root);
    await request(app).post('/api/v1/backend/pages').set(KEY).send(ad);
    observed = [];
  });

  const html = path => request(app).get(path).set('Accept', 'text/html');
  const json = path => request(app).get(path).set('Accept', 'application/json');

  test('a record address renders the record page with the record, kept as long as the endpoint answer is fresh', async () => {
    const response = await html('/ad/job/energy-consultant-7');

    expect(response.status).toBe(200);
    expect(response.text).toBe('<h1>Job ad</h1><p>Energy consultant 7</p>');
    expect(observed).toEqual([{ keepFor: 90, cacheable: true }]);
  });

  test('the page at its own address has no record and no limit', async () => {
    const response = await html('/ad');

    expect(response.text).toBe('<h1>Job ad</h1>');
    expect(observed).toEqual([{ keepFor: undefined, cacheable: true }]);
  });

  test('as JSON, the page with the record under record', async () => {
    const response = await json('/ad/job/x-7');

    expect(response.status).toBe(200);
    expect(response.body.id).toBe(ad.id);
    expect(response.body.record).toEqual({ id: '7', title: 'Energy consultant', key: '7' });
    expect((await json('/ad')).body.record).toBeUndefined();
  });

  test('an answer past its lifetime renders the record, but nothing keeps it', async () => {
    answer = { ...answer, cache: 'STALE', fresh: 0 };

    expect((await html('/ad/job/x-7')).status).toBe(200);
    expect(observed).toEqual([{ keepFor: 0, cacheable: true }]);
  });

  test('an unknown key answers 404', async () => {
    expect((await html('/ad/job/x-8')).status).toBe(404);
    expect((await json('/ad/job/x-8')).status).toBe(404);
  });

  test('a source without a usable answer gives 502, a late one 504, in HTML and JSON', async () => {
    answer = { status: 502, error: 'bad', cache: 'MISS', fresh: 0 };
    const bad = await html('/ad/job/x-7');
    expect(bad.status).toBe(502);
    expect(bad.headers['content-type']).toContain('text/html');
    expect((await json('/ad/job/x-7')).body).toEqual({ error: 'The source of this page is not available' });

    answer = { status: 504, error: 'late', cache: 'MISS', fresh: 0 };
    expect((await html('/ad/job/x-7')).status).toBe(504);
    expect((await json('/ad/job/x-7')).body).toEqual({ error: 'The source of this page did not answer in time' });
  });
});
