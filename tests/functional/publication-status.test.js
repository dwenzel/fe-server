/**
 * Functional test for the publication status: time and fingerprint per page and independent item,
 * stable for identical content and changed with the content.
 */
import request from 'supertest';
import { v4 as uuidv4 } from 'uuid';
import { describe, test, expect, beforeAll, afterAll } from '@jest/globals';
import { rootPage } from '../fixtures/test-pages.js';

const API_URL = process.env.API_URL || 'http://localhost:8080';
const API_KEY = process.env.API_KEY || 'test-api-key';

describe('Publication status', () => {
  const backend = (method, route) => request(API_URL)[method](`/api/v1/backend${route}`).set('X-Api-Key', API_KEY);
  const status = async () => (await backend('get', '/status')).body;
  const page = { id: uuidv4(), parent: rootPage.id, slug: `status-${uuidv4()}`, name: 'Status', slots: { main: [{ id: uuidv4(), type: 'text', data: { text: 'embedded' } }] } };
  const teaser = { id: uuidv4(), type: 'text', data: { text: 'independent' } };

  beforeAll(async () => {
    if ((await backend('get', `/pages/${rootPage.id}`)).status === 404) {
      expect((await backend('post', '/pages').send(rootPage)).status).toBe(201);
    }
  });

  afterAll(async () => {
    await backend('delete', `/pages/${page.id}`);
    await backend('delete', `/items/${teaser.id}`);
  });

  test('lists a published page and independent item with time and fingerprint, as answered on publishing', async () => {
    const before = new Date().toISOString();
    const published = await backend('post', '/pages').send(page);
    const item = await backend('post', '/items').send(teaser);

    const body = await status();
    const pageStatus = body.pages.find(entry => entry.id === page.id);
    const itemStatus = body.items.find(entry => entry.id === teaser.id);

    expect(body).toHaveProperty('target');
    expect(pageStatus.fingerprint).toBe(published.body.fingerprint);
    expect(itemStatus.fingerprint).toBe(item.body.fingerprint);
    expect(pageStatus.publishedAt >= before).toBe(true);
    expect(body.items.find(entry => entry.id === page.slots.main[0].id)).toBeUndefined();
  });

  test('identical content keeps the fingerprint and updates the time; changed content changes it', async () => {
    const earlier = (await status()).pages.find(entry => entry.id === page.id);

    const same = await backend('put', `/pages/${page.id}`).send({ ...page });
    const sameStatus = (await status()).pages.find(entry => entry.id === page.id);
    const changed = await backend('post', '/batch').send({ entries: [{ action: 'publish', page: { ...page, name: 'Changed' } }] });

    expect(same.body.fingerprint).toBe(earlier.fingerprint);
    expect(sameStatus.publishedAt >= earlier.publishedAt).toBe(true);
    expect(changed.body.results[0].fingerprint).not.toBe(earlier.fingerprint);
    expect((await status()).pages.find(entry => entry.id === page.id).fingerprint).toBe(changed.body.results[0].fingerprint);
  });

  test('a removed page leaves the status; the status needs the API key', async () => {
    const leaf = { id: uuidv4(), parent: rootPage.id, slug: `leaf-${uuidv4()}`, name: 'Leaf' };
    await backend('post', '/pages').send(leaf);
    await backend('delete', `/pages/${leaf.id}`);

    expect((await status()).pages.find(entry => entry.id === leaf.id)).toBeUndefined();
    expect((await request(API_URL).get('/api/v1/backend/status')).status).toBe(401);
  });
});
