import request from 'supertest';
import { v4 as uuidv4 } from 'uuid';
import { describe, test, expect, afterAll } from '@jest/globals';

const API_URL = process.env.API_URL || 'http://localhost:8080';
const API_KEY = process.env.API_KEY || 'test-api-key';

const backend = {
  post: (path, body) => request(API_URL).post(`/api/v1/backend${path}`).set('X-Api-Key', API_KEY).send(body),
  delete: (path) => request(API_URL).delete(`/api/v1/backend${path}`).set('X-Api-Key', API_KEY),
  get: (path) => request(API_URL).get(`/api/v1/backend${path}`).set('X-Api-Key', API_KEY)
};

const text = (value) => ({ id: uuidv4(), type: 'dynamic', data: { text: value } });

describe('Page content', () => {
  const created = [];
  const createPage = async (page) => {
    const response = await backend.post('/pages', page);
    expect(response.status).toBe(201);
    created.unshift(page.id);
    return page;
  };

  afterAll(async () => {
    for (const id of created) {
      await backend.delete(`/pages/${id}`);
    }
  });

  test('a page with type, data, locale and assets is stored as submitted', async () => {
    const page = await createPage({
      id: uuidv4(),
      type: 'default',
      data: { description: 'Typed page' },
      locale: 'en-US',
      assets: [{ kind: 'script', src: '/bundles/app.js' }]
    });

    const stored = await backend.get(`/pages/${page.id}`);

    expect(stored.body).toEqual({ ...page, slots: {} });
  });

  test('invalid type, locale and assets are reported together', async () => {
    const response = await backend.post('/pages', { id: uuidv4(), type: 'gallery', locale: 'en_US', assets: [{ kind: 'font', src: 'x' }] });

    expect(response.status).toBe(400);
    expect(response.body.violations.map(v => v.location)).toEqual(['/locale', '/assets/0/kind', '/type']);
  });

  test('the navigation object is stored and delivered; an unknown property is named', async () => {
    const page = await createPage({ id: uuidv4(), navigation: { title: 'Short', hidden: true, position: 2, section: true } });

    expect((await backend.get(`/pages/${page.id}`)).body.navigation).toEqual(page.navigation);

    const response = await backend.post('/pages', { id: uuidv4(), navigation: { sorting: 1 } });
    expect(response.status).toBe(400);
    expect(response.body.violations.map(v => v.location)).toEqual(['/navigation/sorting']);
  });

  test('the locale is stored in its canonical spelling', async () => {
    const page = await createPage({ id: uuidv4(), locale: 'en-gb' });

    expect((await backend.get(`/pages/${page.id}`)).body.locale).toBe('en-GB');
  });

  test('a page without locale is delivered with the locale of its nearest ancestor', async () => {
    const branch = await createPage({ id: uuidv4(), slug: 'en-branch', locale: 'en-US' });
    const child = await createPage({ id: uuidv4(), parent: branch.id, slug: 'child' });

    const delivered = await request(API_URL).get(`/api/v1/pages/${child.id}`).set('Accept', 'application/json');
    const stored = await backend.get(`/pages/${child.id}`);

    expect(delivered.body.locale).toBe('en-US');
    expect(stored.body.locale).toBeUndefined();
  });

  test('a page with child pages cannot be deleted', async () => {
    const parent = await createPage({ id: uuidv4(), slug: 'parent' });
    const child = await createPage({ id: uuidv4(), parent: parent.id, slug: 'child' });

    expect((await backend.delete(`/pages/${parent.id}`)).status).toBe(400);
    expect((await backend.delete(`/pages/${child.id}`)).status).toBe(204);
    expect((await backend.delete(`/pages/${parent.id}`)).status).toBe(204);
  });

  test('deleting a page removes its embedded items and keeps referenced independent items', async () => {
    const independent = text('independent');
    expect((await backend.post('/items', independent)).status).toBe(201);
    const embedded = text('embedded');
    const page = await createPage({ id: uuidv4(), slots: { main: [embedded, { ref: independent.id }] } });

    expect((await backend.delete(`/pages/${page.id}`)).status).toBe(204);

    expect((await backend.get(`/items/${embedded.id}`)).status).toBe(404);
    expect((await backend.get(`/items/${independent.id}`)).status).toBe(200);
    await backend.delete(`/items/${independent.id}`);
  });

  test('deleting an unknown page answers 404', async () => {
    expect((await backend.delete(`/pages/${uuidv4()}`)).status).toBe(404);
  });
});
