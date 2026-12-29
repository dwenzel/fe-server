/**
 * Unit tests: the pages router answers the address of a redirect page with a redirect to its
 * target, and 404 without a reachable target; pages below it are delivered as usual
 */
import { v4 as uuidv4 } from 'uuid';
import { describe, test, expect, beforeEach, jest } from '@jest/globals';
import express from 'express';
import request from 'supertest';
import PagesMiddleware from '../../../src/middleware/pages.js';
import ItemsMiddleware from '../../../src/middleware/items.js';
import { ContentStore } from '../../../src/services/content/content-store.js';
import { prepareTemplateSet } from '../../../src/services/templates/template-set.js';
import { MemoryPageTreeCache } from '../../../src/services/templates/page-tree-cache.js';
import { createClientCacheMiddleware } from '../../../src/middleware/clientCache.js';
import { clientCacheFrom } from '../../../src/config/client-cache.js';
import { createPagesRouter } from '../../../src/routers/pagesRouter.js';

// The server's logger writes files; the router imports it
jest.mock('../../../src/services/logger.js', () => ({ __esModule: true, default: { info() {}, warn() {}, error() {}, debug() {} } }));

const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn() };
const KEY = { 'X-Api-Key': process.env.API_KEY };
const prepared = prepareTemplateSet({ location: 'examples/example-set' });

describe('Pages router with redirect pages', () => {
  let app;
  const root = { id: uuidv4(), isRoot: true, slug: '', name: 'Home' };
  const careers = { id: uuidv4(), parent: root.id, slug: 'careers', name: 'Careers', redirect: { firstChild: true } };
  const ad = { id: uuidv4(), parent: careers.id, slug: 'ad', name: 'Job ad', navigation: { position: 2 } };
  const about = { id: uuidv4(), parent: careers.id, slug: 'about', name: 'About', navigation: { position: 1 } };

  const publish = async page => {
    const response = await request(app).post('/api/v1/backend/pages').set(KEY).send(page);
    expect(response.status).toBe(201);
  };
  const html = path => request(app).get(path).set('Accept', 'text/html').redirects(0);
  const json = path => request(app).get(path).set('Accept', 'application/json').redirects(0);

  beforeEach(async () => {
    const store = new ContentStore(prepared.types);
    const cache = new MemoryPageTreeCache(store.repository);
    const pages = new PagesMiddleware(logger, store, undefined, cache);
    const items = new ItemsMiddleware(logger, store);
    app = express();
    app.use(express.json());
    app.use('/api/v1/backend/pages', pages.getRouter());
    app.use(createClientCacheMiddleware(clientCacheFrom({})));
    app.use(createPagesRouter(pages, items, null, null, prepared.types, null, null, cache));
    for (const page of [root, careers, ad, about]) {
      await publish(page);
    }
  });

  test('the address of a redirect page answers 307 to the first child, with the query string', async () => {
    const response = await html('/careers?ref=menu');

    expect(response.status).toBe(307);
    expect(response.headers.location).toBe('/careers/about?ref=menu');
    expect(response.headers['cache-control']).toBe('no-cache');
  });

  test('JSON requests get the same redirect', async () => {
    const response = await json('/careers');

    expect(response.status).toBe(307);
    expect(response.headers.location).toBe('/careers/about');
  });

  test('the target follows publishes', async () => {
    await publish({ ...about, navigation: { position: 3 } });

    expect((await html('/careers')).headers.location).toBe('/careers/ad');
  });

  test('a page id, an address and the status of the page; the page lifetime in Cache-Control', async () => {
    await publish({ id: uuidv4(), parent: root.id, slug: 'jobs', name: 'Jobs', redirect: { page: ad.id, status: 308 }, cache: { maxAge: 600 } });
    await publish({ id: uuidv4(), parent: root.id, slug: 'partner', name: 'Partner', redirect: { url: 'https://partner.example.org/', status: 301 } });

    const jobs = await html('/jobs');
    expect([jobs.status, jobs.headers.location, jobs.headers['cache-control']]).toEqual([308, '/careers/ad', 'public, max-age=600']);
    const partner = await html('/partner');
    expect([partner.status, partner.headers.location]).toEqual([301, 'https://partner.example.org/']);
  });

  test('pages below a redirect page are delivered as usual', async () => {
    const response = await json('/careers/ad');

    expect(response.status).toBe(200);
    expect(response.body.id).toBe(ad.id);
  });

  test('without a reachable target the address answers 404, in HTML and JSON', async () => {
    await publish({ id: uuidv4(), parent: root.id, slug: 'gone', name: 'Gone', redirect: { page: uuidv4() } });

    expect((await html('/gone')).status).toBe(404);
    expect((await json('/gone')).status).toBe(404);
  });
});
