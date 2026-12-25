/**
 * Unit tests: every write of a page marks the page tree of the menus outdated, writes of items do not
 */
import { v4 as uuidv4 } from 'uuid';
import { describe, test, expect, beforeEach, jest } from '@jest/globals';
import express from 'express';
import request from 'supertest';
import PagesMiddleware from '../../../src/middleware/pages.js';
import ItemsMiddleware from '../../../src/middleware/items.js';
import { BatchMiddleware } from '../../../src/middleware/batch.js';
import { ContentStore } from '../../../src/services/content/content-store.js';
import { TypeRegistry } from '../../../src/services/types/type-registry.js';

const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn() };
const KEY = { 'X-Api-Key': process.env.API_KEY };
const registry = new TypeRegistry([
  { name: 'default', kind: 'page', slots: { main: {} } },
  { name: 'text', kind: 'item', schema: { type: 'object', properties: { text: { type: 'string' } } } }
]);

describe('Invalidation of the page tree', () => {
  let app;
  let cache;
  let store;
  const root = { id: uuidv4(), isRoot: true, slug: '', name: 'Home' };

  beforeEach(() => {
    cache = { invalidate: jest.fn(), tree: jest.fn() };
    store = new ContentStore(registry);
    const pages = new PagesMiddleware(logger, store, undefined, cache);
    const items = new ItemsMiddleware(logger, store);
    app = express();
    app.use(express.json());
    app.use('/pages', pages.getRouter());
    app.use('/items', items.getRouter());
    app.use('/batch', new BatchMiddleware(logger, pages, items).getRouter());
  });

  test('publishing, republishing and removing a page each invalidate it', async () => {
    await request(app).post('/pages').set(KEY).send(root);
    await request(app).put(`/pages/${root.id}`).set(KEY).send({ ...root, name: 'Start' });
    await request(app).delete(`/pages/${root.id}`).set(KEY);

    expect(cache.invalidate).toHaveBeenCalledTimes(3);
  });

  test('each page of a batch invalidates it; a rejected page does not', async () => {
    const child = { id: uuidv4(), parent: root.id, slug: 'a', name: 'A' };
    const invalid = { id: uuidv4(), parent: root.id, slug: 'not valid!', name: 'B' };

    await request(app).post('/batch').set(KEY).send({ entries: [root, child, invalid].map(page => ({ action: 'publish', page })) });

    expect(cache.invalidate).toHaveBeenCalledTimes(2);
  });

  test('a failed write still invalidates it', async () => {
    jest.spyOn(store.repository, 'replacePage').mockRejectedValueOnce(new Error('disk full'));

    await request(app).post('/pages').set(KEY).send(root);

    expect(cache.invalidate).toHaveBeenCalledTimes(1);
  });

  test('items do not invalidate it', async () => {
    const item = { id: uuidv4(), type: 'text', data: { text: 'x' } };
    await request(app).post('/items').set(KEY).send(item);
    await request(app).delete(`/items/${item.id}`).set(KEY);

    expect(cache.invalidate).not.toHaveBeenCalled();
  });
});
