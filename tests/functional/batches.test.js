/**
 * Functional test for batches: pages and items in one request, ordered by their dependencies,
 * one rejected entry among applied ones, removal of a branch, and the body size limit.
 */
import request from 'supertest';
import { v4 as uuidv4 } from 'uuid';
import { describe, test, expect, beforeAll, afterAll } from '@jest/globals';
import { rootPage } from '../fixtures/test-pages.js';

const API_URL = process.env.API_URL || 'http://localhost:8080';
const API_KEY = process.env.API_KEY || 'test-api-key';

describe('Batches', () => {
  const backend = (method, route) => request(API_URL)[method](`/api/v1/backend${route}`).set('X-Api-Key', API_KEY);
  const batch = entries => backend('post', '/batch').send({ entries });
  const slug = `batch-${uuidv4()}`;
  const section = { id: uuidv4(), parent: rootPage.id, slug, name: 'Section' };
  const child = { id: uuidv4(), parent: section.id, slug: 'child', name: 'Child' };
  const teaser = { id: uuidv4(), type: 'text', data: { headline: 'Shared teaser', text: 'Referred to by the child' } };

  beforeAll(async () => {
    if ((await backend('get', `/pages/${rootPage.id}`)).status === 404) {
      expect((await backend('post', '/pages').send(rootPage)).status).toBe(201);
    }
  });

  afterAll(async () => {
    await batch([{ action: 'remove', page: child.id }, { action: 'remove', page: section.id }, { action: 'remove', item: teaser.id }]);
  });

  test('a child sent before its parent, and a page before the item it refers to, are applied', async () => {
    const response = await batch([
      { action: 'publish', page: { ...child, slots: { main: [{ ref: teaser.id }] } } },
      { action: 'publish', page: section },
      { action: 'publish', item: teaser }
    ]);

    expect(response.status).toBe(200);
    expect(response.body.results.map(result => result.status)).toEqual(['created', 'created', 'created']);
    const page = await request(API_URL).get(`/${slug}/child`).set('Accept', 'text/html');
    expect(page.status).toBe(200);
    expect(page.text).toContain('Shared teaser');
  });

  test('an invalid entry is reported; the other entries of the batch are applied', async () => {
    const valid = { id: uuidv4(), type: 'text', data: { text: 'valid' } };
    const invalid = { id: uuidv4(), type: 'gallery', data: {} };

    const response = await batch([{ action: 'publish', item: invalid }, { action: 'publish', item: valid }]);

    expect(response.body).toMatchObject({ applied: 1, rejected: 1 });
    expect(response.body.results[0].violations.map(v => v.location)).toEqual(['/type']);
    expect((await backend('get', `/items/${valid.id}`)).status).toBe(200);
    await backend('delete', `/items/${valid.id}`);
  });

  test('a branch removed in one batch is gone, and its path answers with 404', async () => {
    const branch = { id: uuidv4(), parent: section.id, slug: 'branch', name: 'Branch' };
    const leaf = { id: uuidv4(), parent: branch.id, slug: 'leaf', name: 'Leaf' };
    await batch([{ action: 'publish', page: branch }, { action: 'publish', page: leaf }]);

    const response = await batch([{ action: 'remove', page: branch.id }, { action: 'remove', page: leaf.id }]);

    expect(response.body.results.map(result => result.status)).toEqual(['removed', 'removed']);
    expect((await request(API_URL).get(`/${slug}/branch/leaf`).set('Accept', 'text/html')).status).toBe(404);
  });

  test('a body above the size limit is answered with 413 and applies nothing', async () => {
    const big = { id: uuidv4(), type: 'text', data: { text: 'x'.repeat(11 * 1024 * 1024) } };

    const response = await batch([{ action: 'publish', item: big }]);

    expect(response.status).toBe(413);
    expect((await backend('get', `/items/${big.id}`)).status).toBe(404);
  });
});
