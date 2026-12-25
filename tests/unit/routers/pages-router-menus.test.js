/**
 * Unit tests: the pages router takes the page tree of the menus from the cache, so rendering a
 * page reads the stored pages only after a page was written or another set's menus need other values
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
import { MemoryPageTreeCache } from '../../../src/services/templates/page-tree-cache.js';
import { createPagesRouter } from '../../../src/routers/pagesRouter.js';

// The server's logger writes files; the router imports it
jest.mock('../../../src/services/logger.js', () => ({ __esModule: true, default: { info() {}, warn() {}, error() {}, debug() {} } }));

const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn() };
const KEY = { 'X-Api-Key': process.env.API_KEY };
const prepared = prepareTemplateSet({ location: 'examples/example-set' });

describe('Pages router with a page tree cache', () => {
  let app;
  let store;
  let reads;
  let cache;
  const root = { id: uuidv4(), isRoot: true, slug: '', name: 'Home' };
  const about = { id: uuidv4(), parent: root.id, slug: 'about', name: 'About' };

  /** An app for a set, sharing the store and cache, as the server does across activations. */
  const appFor = documents => {
    const pages = new PagesMiddleware(logger, store, undefined, cache);
    const items = new ItemsMiddleware(logger, store);
    const result = express();
    result.use(express.json());
    result.use('/api/v1/backend/pages', pages.getRouter());
    result.use('/api/v1/backend/items', items.getRouter());
    result.use(createPagesRouter(pages, items, null, null, prepared.types, documents, null, cache));
    return result;
  };
  const render = path => request(app).get(path).set('Accept', 'text/html');

  beforeEach(async () => {
    store = new ContentStore(prepared.types);
    reads = jest.spyOn(store.repository, 'listPages');
    cache = new MemoryPageTreeCache(store.repository);
    app = appFor(new DocumentRenderer(prepared));
    await request(app).post('/api/v1/backend/pages').set(KEY).send(root);
    await request(app).post('/api/v1/backend/pages').set(KEY).send(about);
    reads.mockClear();
  });

  test('pages rendered one after the other read the stored pages once', async () => {
    expect((await render('/about')).text).toContain('href="/about"');
    await render('/');
    await render('/about');

    expect(reads).toHaveBeenCalledTimes(1);
  });

  test('items published between two requests do not make the second read the pages', async () => {
    await render('/about');
    await request(app).post('/api/v1/backend/items').set(KEY).send({ id: uuidv4(), type: 'text', data: { text: 'x' } });
    await render('/about');

    expect(reads).toHaveBeenCalledTimes(1);
  });

  test('a page published between two requests appears in the menu of the second', async () => {
    await render('/about');
    await request(app).post('/api/v1/backend/pages').set(KEY).send({ id: uuidv4(), parent: root.id, slug: 'news', name: 'News' });
    const html = (await render('/about')).text;

    expect(reads).toHaveBeenCalledTimes(2);
    expect(html).toContain('href="/news"');
  });

  test('a set whose menus read other values rebuilds the tree, without a page write', async () => {
    await render('/about');
    const manifest = { ...prepared.set.manifest, menus: { ...prepared.set.manifest.menus, mainMenu: { ...prepared.set.manifest.menus.mainMenu, entryData: { short: 'metadata.title' } } } };
    const other = new DocumentRenderer({ ...prepared, set: { ...prepared.set, manifest } });
    app = appFor(other);

    await render('/about');
    await render('/about');

    expect(other.menuDeclarations.mainMenu.entryData).toEqual({ short: 'metadata.title' });
    expect(reads).toHaveBeenCalledTimes(2);
  });
});
