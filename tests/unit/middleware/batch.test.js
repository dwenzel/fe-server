/**
 * Unit tests for batches: ordering by dependencies, per-entry results, rejected parents, removals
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
  { name: 'text', kind: 'item', schema: { type: 'object', required: ['text'], properties: { text: { type: 'string' } } } },
  { name: 'box', kind: 'item', slots: { inner: {} } }
]);

describe('Batches', () => {
  let app;
  let store;
  let pages;

  beforeEach(() => {
    store = new ContentStore(registry);
    pages = new PagesMiddleware(logger, store);
    const items = new ItemsMiddleware(logger, store);
    app = express();
    app.use(express.json());
    app.use('/batch', new BatchMiddleware(logger, pages, items).getRouter());
  });

  const batch = entries => request(app).post('/batch').set(KEY).send({ entries });
  const root = { id: uuidv4(), isRoot: true, slug: '', name: 'Home' };
  const child = (parent, slug, extra = {}) => ({ id: uuidv4(), parent: parent.id, slug, name: slug, ...extra });
  const text = value => ({ id: uuidv4(), type: 'text', data: { text: value } });

  test('applies a parent after its child was sent first, and reports each entry in the order sent', async () => {
    const parent = child(root, 'parent');
    const grandchild = child(parent, 'grandchild');

    const response = await batch([
      { action: 'publish', page: grandchild },
      { action: 'publish', page: parent },
      { action: 'publish', page: root }
    ]);

    const fingerprint = expect.stringMatching(/^sha256:/);
    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      applied: 3,
      rejected: 0,
      results: [
        { index: 0, action: 'publish', kind: 'page', id: grandchild.id, status: 'created', fingerprint },
        { index: 1, action: 'publish', kind: 'page', id: parent.id, status: 'created', fingerprint },
        { index: 2, action: 'publish', kind: 'page', id: root.id, status: 'created', fingerprint }
      ]
    });
    expect(await pages.pathOf(grandchild.id)).toBe('/parent/grandchild');
  });

  test('applies items before the pages and items that refer to them; a second publication replaces', async () => {
    const referenced = text('shared');
    const box = { id: uuidv4(), type: 'box', slots: { inner: [{ ref: referenced.id }] } };
    const page = { ...root, slots: { main: [{ ref: box.id }, text('own')] } };

    const first = await batch([{ action: 'publish', page }, { action: 'publish', item: box }, { action: 'publish', item: referenced }]);
    const second = await batch([{ action: 'publish', item: { ...referenced, data: { text: 'changed' } } }]);

    expect(first.body.results.map(r => r.status)).toEqual(['created', 'created', 'created']);
    expect(second.body.results[0].status).toBe('replaced');
    expect((await store.getItem(referenced.id)).data.text).toBe('changed');
  });

  test('one invalid entry is reported with its violations; the others are applied', async () => {
    const valid = [text('a'), text('b'), text('c'), text('d')];
    const invalid = { id: uuidv4(), type: 'text', data: {} };

    const response = await batch([...valid.slice(0, 2), invalid, ...valid.slice(2)].map(item => ({ action: 'publish', item })));

    expect(response.body.applied).toBe(4);
    expect(response.body.rejected).toBe(1);
    expect(response.body.results[2]).toMatchObject({ index: 2, status: 'rejected', statusCode: 400, error: 'Invalid item' });
    expect(response.body.results[2].violations[0].id).toBe(invalid.id);
    for (const item of valid) {
      expect(await store.hasItem(item.id)).toBe(true);
    }
  });

  test('the child of a rejected parent is rejected, naming the parent', async () => {
    await batch([{ action: 'publish', page: root }]);
    const parent = child(root, 'bad slug!');
    const below = child(parent, 'below');

    const response = await batch([{ action: 'publish', page: below }, { action: 'publish', page: parent }]);

    expect(response.body.results[1]).toMatchObject({ status: 'rejected', statusCode: 400 });
    expect(response.body.results[0]).toMatchObject({
      status: 'rejected',
      statusCode: 400,
      violations: [{ id: below.id, location: '/parent', message: `parent page ${parent.id} was rejected in this batch` }]
    });
  });

  test('removes a branch in one batch, children first, whatever the order sent', async () => {
    const section = child(root, 'section');
    const leaf = child(section, 'leaf');
    const deeper = child(leaf, 'deeper');
    await batch([root, section, leaf, deeper].map(page => ({ action: 'publish', page })));

    const response = await batch([section, deeper, leaf].map(page => ({ action: 'remove', page: page.id })));

    expect(response.body.results.map(r => r.status)).toEqual(['removed', 'removed', 'removed']);
    expect(await pages.hasPage(section.id)).toBe(false);
  });

  test('a page with child pages left is not removed; removing items and unknown ids is reported', async () => {
    const section = child(root, 'section');
    const leaf = child(section, 'leaf');
    const item = text('gone');
    await batch([{ action: 'publish', page: root }, { action: 'publish', page: section }, { action: 'publish', page: leaf }, { action: 'publish', item }]);

    const response = await batch([{ action: 'remove', page: section.id }, { action: 'remove', item: item.id }, { action: 'remove', item: uuidv4() }]);

    expect(response.body.results[0]).toMatchObject({ status: 'rejected', statusCode: 400 });
    expect(response.body.results[0].error).toMatch(/child pages/);
    expect(response.body.results[1].status).toBe('removed');
    expect(response.body.results[2]).toMatchObject({ status: 'rejected', statusCode: 404, error: 'Item not found' });
  });

  test('malformed entries are rejected on their own', async () => {
    const response = await batch([
      'x',
      { action: 'move', page: root },
      { action: 'publish', page: root, item: text('x') },
      { action: 'publish', page: { name: 'no id' } },
      { action: 'remove', item: '' },
      { action: 'publish', page: root }
    ]);

    expect(response.body.results.map(r => r.error || r.status)).toEqual([
      'an entry must have the action publish or remove',
      'an entry must have the action publish or remove',
      'an entry must name either a page or an item',
      'a published page must be an object with an id',
      'a removal names the id of the item',
      'created'
    ]);
  });

  test('a body without a list of entries is answered with 400; the API key is required', async () => {
    expect((await request(app).post('/batch').set(KEY).send({ pages: [] })).status).toBe(400);
    expect((await request(app).post('/batch').send({ entries: [] })).status).toBe(401);
    expect((await batch([])).body).toEqual({ applied: 0, rejected: 0, results: [] });
  });
});
