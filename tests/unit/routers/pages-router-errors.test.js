/**
 * Unit tests: error answers of the pages router. A named page, else the error template of the set,
 * else the built-in page; at the requested address, with the error status, without internals.
 */
import { v4 as uuidv4 } from 'uuid';
import { describe, test, expect, beforeEach, jest } from '@jest/globals';
import express from 'express';
import request from 'supertest';
import PagesMiddleware from '../../../src/middleware/pages.js';
import ItemsMiddleware from '../../../src/middleware/items.js';
import { ContentStore } from '../../../src/services/content/content-store.js';
import { prepareTemplateSet } from '../../../src/services/templates/template-set.js';
import { DocumentRenderer } from '../../../src/services/templates/document-renderer.js';
import { createPagesRouter } from '../../../src/routers/pagesRouter.js';

// The server's logger writes files; the router imports it
jest.mock('../../../src/services/logger.js', () => ({ __esModule: true, default: { info() {}, warn() {}, error() {}, debug() {} } }));

const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn() };
const prepared = prepareTemplateSet({ location: 'examples/example-set' });

describe('Pages router error answers', () => {
  let store;
  let pages;
  let documents;
  const root = { id: uuidv4(), isRoot: true, slug: '', name: 'Home', locale: 'de-DE' };
  const english = { id: uuidv4(), parent: root.id, slug: 'en', name: 'English', locale: 'en-US' };

  const appFor = docs => {
    const items = new ItemsMiddleware(logger, store);
    const app = express();
    app.use(createPagesRouter(pages, items, null, null, prepared.types, docs));
    return app;
  };
  const html = (app, path) => request(app).get(path).set('Accept', 'text/html');

  beforeEach(async () => {
    store = new ContentStore(prepared.types);
    pages = new PagesMiddleware(logger, store);
    await store.repository.replacePage(root, null);
    await store.repository.replacePage(english, null);
    documents = new DocumentRenderer(prepared);
  });

  test('an unknown address answers 404 there with the error template of the set, in the locale of the nearest page', async () => {
    const response = await html(appFor(documents), '/en/missing/deeper');

    expect(response.status).toBe(404);
    expect(response.text).toContain('<html lang="en-US">');
    expect(response.text).toContain('<h1>404</h1>');
    expect(response.headers.location).toBeUndefined();
  });

  test('without a named page and without a set template, the built-in page answers', async () => {
    const response = await html(appFor(null), '/missing');

    expect(response.status).toBe(404);
    expect(response.text).toContain('<h1>404</h1>');
    expect(response.text).not.toContain('/api/v1');
    expect(response.text).not.toContain('Frontend Server');
  });

  test('unknown page and item ids requested as HTML answer with the error page; as JSON unchanged', async () => {
    const app = appFor(documents);
    for (const path of [`/api/v1/pages/${uuidv4()}`, `/api/v1/items/${uuidv4()}`]) {
      const response = await html(app, path);
      expect(response.status).toBe(404);
      expect(response.text).toContain('<h1>404</h1>');
    }
    expect((await request(app).get(`/api/v1/pages/${uuidv4()}`).set('Accept', 'application/json')).body).toEqual({ error: 'Page not found' });
    expect((await request(app).get('/missing').set('Accept', 'application/json')).body).toEqual({ error: 'Page not found' });
  });

  test('a page that fails to render answers 500 with the error page in its locale, without the cause', async () => {
    documents.page = () => { throw new Error('secret cause at /srv/app/x.js:1:2'); };

    const response = await html(appFor(documents), '/en');

    expect(response.status).toBe(500);
    expect(response.text).toContain('<html lang="en-US">');
    expect(response.text).toContain('<h1>500</h1>');
    expect(response.text).not.toContain('secret cause');
  });

  test('when the set template fails too, the built-in page answers', async () => {
    documents.page = () => { throw new Error('page broken'); };
    documents.error = () => { throw new Error('template broken'); };

    const response = await html(appFor(documents), '/en');

    expect(response.status).toBe(500);
    expect(response.text).toContain('<p>The page could not be displayed</p>');
    expect(response.text).not.toContain('broken');
  });

  test('an error before rendering answers 500 with the error page as HTML, and as JSON unchanged', async () => {
    store.repository.resolveNearest = async () => { throw new Error('database gone'); };
    const app = appFor(documents);

    const response = await html(app, '/en');
    expect(response.status).toBe(500);
    expect(response.text).toContain('<h1>500</h1>');
    expect(response.text).not.toContain('database gone');

    const json = await request(app).get('/en').set('Accept', 'application/json');
    expect(json.status).toBe(500);
    expect(json.body).toEqual({ error: 'Internal server error' });
  });
});
