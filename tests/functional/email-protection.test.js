/**
 * Functional test: the example set switches on email protection, so email links in its documents
 * are delivered encrypted, while the data keeps the plain address
 */
import request from 'supertest';
import { v4 as uuidv4 } from 'uuid';
import { describe, test, expect, beforeAll, afterAll } from '@jest/globals';
import { rootPage } from '../fixtures/test-pages.js';

const API_URL = process.env.API_URL || 'http://localhost:8080';
const API_KEY = process.env.API_KEY || 'test-api-key';

describe('Protected email links', () => {
  const backend = (method, route) => request(API_URL)[method](`/api/v1/backend${route}`).set('X-Api-Key', API_KEY);
  const news = { id: uuidv4(), type: 'news', data: { author: 'Ada', email: 'ada@example.org' } };
  const page = { id: uuidv4(), parent: rootPage.id, slug: `email-${uuidv4()}`, name: 'Email', slots: { main: [{ ref: news.id }] } };

  beforeAll(async () => {
    if ((await backend('get', `/pages/${rootPage.id}`)).status === 404) {
      expect((await backend('post', '/pages').send(rootPage)).status).toBe(201);
    }
    expect((await backend('post', '/batch').send({ entries: [{ action: 'publish', item: news }, { action: 'publish', page }] })).body.applied).toBe(2);
  });

  afterAll(async () => {
    await backend('post', '/batch').send({ entries: [{ action: 'remove', page: page.id }, { action: 'remove', item: news.id }] });
  });

  test('the page delivers the link encrypted, with the address shown with (at)', async () => {
    const html = (await request(API_URL).get(`/${page.slug}`).set('Accept', 'text/html')).text;

    expect(html).toContain('<a href="#" data-mailto-token="nbjmup+bebAfybnqmf/psh" data-mailto-vector="1">ada(at)example.org</a>');
    expect(html).not.toContain('mailto:ada@example.org');
  });

  test('the data of the item keeps the plain address', async () => {
    const response = await request(API_URL).get(`/api/v1/items/${news.id}`).set('Accept', 'application/json');

    expect(response.body.data.email).toBe('ada@example.org');
  });
});
