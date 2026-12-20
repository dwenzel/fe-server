/**
 * Functional tests for the static files of the active template set.
 * The server under test runs with the example set, whose public path is /assets.
 */
import request from 'supertest';
import { v4 as uuidv4 } from 'uuid';
import { describe, test, expect, beforeAll, afterAll } from '@jest/globals';

const API_URL = process.env.API_URL || 'http://localhost:8080';
const API_KEY = process.env.API_KEY || 'test-api-key';

describe('Static files of the template set', () => {
  const backend = (method, route) => request(API_URL)[method](`/api/v1/backend${route}`).set('X-Api-Key', API_KEY);
  const root = { id: uuidv4(), isRoot: true, slug: '', name: 'Root for static files' };
  const assetsPage = { id: uuidv4(), parent: root.id, slug: 'assets', name: 'A page named like the public path' };
  let createdRoot = false;

  beforeAll(async () => {
    // A page whose path is the public path; it must not be reached
    const existingRoot = await request(API_URL).get('/').set('Accept', 'application/json');
    if (existingRoot.status === 200) {
      assetsPage.parent = existingRoot.body.id;
    } else {
      expect((await backend('post', '/pages').send(root)).status).toBe(201);
      createdRoot = true;
    }
    expect((await backend('post', '/pages').send(assetsPage)).status).toBe(201);
  });

  afterAll(async () => {
    await backend('delete', `/pages/${assetsPage.id}`);
    if (createdRoot) {
      await backend('delete', `/pages/${root.id}`);
    }
  });

  test('serves a stylesheet below the public path with a matching content type', async () => {
    const response = await request(API_URL).get('/assets/css/example.css');

    expect(response.status).toBe(200);
    expect(response.type).toBe('text/css');
    expect(response.text).toContain('font-family');
  });

  test('serves a script with a matching content type', async () => {
    const response = await request(API_URL).get('/assets/js/example.js');

    expect(response.status).toBe(200);
    expect(response.type).toMatch(/javascript/);
  });

  test('answers a file the set does not contain with 404, without consulting the page tree', async () => {
    const missing = await request(API_URL).get('/assets/css/missing.css').set('Accept', 'application/json');
    expect(missing.status).toBe(404);
    expect(missing.text).toBe('Not found');

    const atPublicPath = await request(API_URL).get('/assets').set('Accept', 'application/json');
    expect(atPublicPath.status).toBe(404);
    expect(atPublicPath.text).toBe('Not found');
  });
});
