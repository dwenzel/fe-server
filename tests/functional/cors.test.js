/**
 * Cross-origin access on the test server (default CORS_ORIGINS): public reads and their
 * preflight carry CORS headers, the backend API and its preflight carry none.
 */
import request from 'supertest';
import { describe, test, expect } from '@jest/globals';

const API_URL = process.env.API_URL || 'http://localhost:8080';
const API_KEY = process.env.API_KEY || 'test-api-key';
const ORIGIN = 'https://app.example.org';

describe('Cross-origin access', () => {
  test('a public read carries Access-Control-Allow-Origin', async () => {
    const response = await request(API_URL).get('/api/v1/version').set('Origin', ORIGIN);
    expect(response.status).toBe(200);
    expect(response.headers['access-control-allow-origin']).toBe('*');
  });

  test('the preflight of a public read answers 204', async () => {
    const response = await request(API_URL).options('/api/v1/pages')
      .set('Origin', ORIGIN).set('Access-Control-Request-Method', 'GET');
    expect(response.status).toBe(204);
    expect(response.headers['access-control-allow-methods']).toBe('GET,HEAD');
  });

  test('a backend request carries no CORS headers', async () => {
    const response = await request(API_URL).get('/api/v1/backend/pages')
      .set('Origin', ORIGIN).set('X-Api-Key', API_KEY);
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });

  test('the preflight of a backend request carries no CORS headers', async () => {
    const response = await request(API_URL).options('/api/v1/backend/pages')
      .set('Origin', ORIGIN).set('Access-Control-Request-Method', 'POST');
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
    expect(response.headers['access-control-allow-methods']).toBeUndefined();
  });
});
