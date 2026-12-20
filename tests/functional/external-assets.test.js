/**
 * Functional test for files referred to by external address: the address is stored and delivered
 * as published, and the server neither fetches nor rewrites it.
 */
import request from 'supertest';
import { v4 as uuidv4 } from 'uuid';
import { describe, test, expect, beforeAll, afterAll } from '@jest/globals';
import { rootPage } from '../fixtures/test-pages.js';

const API_URL = process.env.API_URL || 'http://localhost:8080';
const API_KEY = process.env.API_KEY || 'test-api-key';

describe('Files by external address', () => {
  const backend = (method, route) => request(API_URL)[method](`/api/v1/backend${route}`).set('X-Api-Key', API_KEY);
  const address = 'https://assets.example.org/fileadmin/_processed_/a/b/csm_photo_4f2c.jpg?v=3&w=800';
  const news = { id: uuidv4(), type: 'news', data: { text: 'With a photo', image: { src: address, alt: 'A photo', width: 800, height: 450 } } };
  const page = { id: uuidv4(), parent: rootPage.id, slug: `external-${uuidv4()}`, name: 'External image', slots: { main: [{ ref: news.id }] } };

  beforeAll(async () => {
    if ((await backend('get', `/pages/${rootPage.id}`)).status === 404) {
      expect((await backend('post', '/pages').send(rootPage)).status).toBe(201);
    }
    expect((await backend('post', '/batch').send({ entries: [{ action: 'publish', page }, { action: 'publish', item: news }] })).body.applied).toBe(2);
  });

  afterAll(async () => {
    await backend('post', '/batch').send({ entries: [{ action: 'remove', page: page.id }, { action: 'remove', item: news.id }] });
  });

  test('the rendered page refers to the image at its published address', async () => {
    const response = await request(API_URL).get(`/${page.slug}`).set('Accept', 'text/html');

    expect(response.status).toBe(200);
    const img = response.text.match(/<img src="([^"]*)" alt="A photo" width="800" height="450">/);
    expect(img).not.toBeNull();
    // As a browser reads the attribute: character references decoded
    const src = img[1].replace(/&#x([0-9a-f]+);/gi, (m, hex) => String.fromCharCode(parseInt(hex, 16))).replace(/&amp;/g, '&');
    expect(src).toBe(address);
  });

  test('the delivered data holds the address unchanged', async () => {
    const response = await request(API_URL).get(`/api/v1/items/${news.id}`).set('Accept', 'application/json');

    expect(response.body.data.image).toEqual(news.data.image);
  });

  test('the type of the set decides what an address may be: a relative path is refused here', async () => {
    const relative = { ...news, id: uuidv4(), data: { image: { src: '/fileadmin/photo.jpg' } } };

    const response = await backend('post', '/items').send(relative);

    expect(response.status).toBe(400);
    expect(response.body.violations[0].location).toBe('/data/image/src');
  });
});
