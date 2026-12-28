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

  describe('versioned addresses', () => {
    let hash;

    beforeAll(async () => {
      const page = await request(API_URL).get('/').set('Accept', 'text/html');
      const match = /href="\/assets\/([0-9a-f]{10})\/css\/example\.css"/.exec(page.text);
      expect(match).not.toBeNull();
      hash = match[1];
    });

    test('pages refer to the shell assets and the helper files with the set hash', async () => {
      const page = await request(API_URL).get('/').set('Accept', 'text/html');

      expect(page.text).toContain(`<script src="/assets/${hash}/js/example.js"></script>`);
      expect(page.text).toContain(`<link rel="icon" href="/assets/${hash}/img/icon.svg"`);
    });

    test('a file with the current set hash is kept for a year, without it revalidated', async () => {
      const versioned = await request(API_URL).get(`/assets/${hash}/css/example.css`);
      const plain = await request(API_URL).get('/assets/css/example.css');

      expect(versioned.status).toBe(200);
      expect(versioned.headers['cache-control']).toBe('public, max-age=31536000, immutable');
      expect(plain.headers['cache-control']).toBe('no-cache');
      expect(versioned.text).toBe(plain.text);
    });

    test('an outdated set hash gets the current file with no-cache', async () => {
      const response = await request(API_URL).get(`/assets/${hash === '0000000000' ? '1111111111' : '0000000000'}/img/icon.svg`);

      expect(response.status).toBe(200);
      expect(response.headers['cache-control']).toBe('no-cache');
    });
  });
});
