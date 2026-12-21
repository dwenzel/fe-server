/**
 * Functional tests for the provisional file redirects. The server under test runs with
 * FILE_REDIRECTS=/test-files/=https://files.example.org and the example set (public path /assets).
 */
import request from 'supertest';
import http from 'node:http';
import { describe, test, expect } from '@jest/globals';

const API_URL = process.env.API_URL || 'http://localhost:8080';
const BASE = 'https://files.example.org';

describe('File redirects', () => {
  test('GET under the prefix answers 307 to the file host, with path and query', async () => {
    const response = await request(API_URL).get('/test-files/_processed_/a/b/photo.jpg?v=2').redirects(0);

    expect(response.status).toBe(307);
    expect(response.headers.location).toBe(`${BASE}/test-files/_processed_/a/b/photo.jpg?v=2`);
    expect(response.headers['cache-control']).toBe('max-age=300');
  });

  test('HEAD is redirected as well, encoded characters stay as sent', async () => {
    const response = await request(API_URL).head('/test-files/Gr%C3%BCn%20Bild.jpg').redirects(0);

    expect(response.status).toBe(307);
    expect(response.headers.location).toBe(`${BASE}/test-files/Gr%C3%BCn%20Bild.jpg`);
  });

  test('other methods are not redirected', async () => {
    const response = await request(API_URL).post('/test-files/upload').send({}).redirects(0);

    expect(response.status).not.toBe(307);
    expect(response.headers.location).toBeUndefined();
  });

  test('a path with a dot segment answers 404', async () => {
    // node:http sends the path as given; URL parsers (and supertest) would resolve the dot segments
    const rawGet = (path) => new Promise((resolve, reject) => {
      const { hostname, port } = new URL(API_URL);
      http.get({ hostname, port, path }, response => {
        response.resume();
        resolve(response);
      }).on('error', reject);
    });

    for (const path of ['/test-files/../api/v1/pages', '/test-files/%2e%2e/api/v1/pages']) {
      const response = await rawGet(path);
      expect(response.statusCode).toBe(404);
      expect(response.headers.location).toBeUndefined();
    }
  });

  test('paths outside the prefix, static files and the API are not redirected', async () => {
    expect((await request(API_URL).get('/test-filesx/a.jpg').redirects(0)).status).not.toBe(307);
    expect((await request(API_URL).get('/assets/css/example.css').redirects(0)).status).toBe(200);
    expect((await request(API_URL).get('/api/v1/version').redirects(0)).status).toBe(200);
  });
});
