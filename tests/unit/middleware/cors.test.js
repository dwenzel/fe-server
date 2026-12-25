/**
 * CORS for public reads only; the backend API never gets CORS headers.
 */
import { describe, test, expect } from '@jest/globals';
import express from 'express';
import request from 'supertest';
import { createCors } from '../../../src/middleware/cors.js';
import { corsFrom } from '../../../src/config/cors.js';

function app(env = {}) {
  const application = express();
  const crossOrigin = createCors(corsFrom(env), 'v1');
  if (crossOrigin) {
    application.use(crossOrigin);
  }
  application.get('/api/v1/query/news', (req, res) => res.json([]));
  application.post('/api/v1/backend/pages', (req, res) => res.status(201).json({}));
  application.get('/api/v1/backend/pages', (req, res) => res.json([]));
  return application;
}

const ORIGIN = 'https://app.example.org';

describe('CORS middleware', () => {
  test('is not installed with CORS_ORIGINS=off', () => {
    expect(createCors(corsFrom({ CORS_ORIGINS: 'off' }), 'v1')).toBeNull();
  });

  test('a public read from another origin is allowed for any origin', async () => {
    const response = await request(app()).get('/api/v1/query/news').set('Origin', ORIGIN);
    expect(response.status).toBe(200);
    expect(response.headers['access-control-allow-origin']).toBe('*');
    expect(response.headers['access-control-allow-credentials']).toBeUndefined();
  });

  test('the preflight of a public read answers 204 with GET and HEAD', async () => {
    const response = await request(app()).options('/api/v1/query/news')
      .set('Origin', ORIGIN).set('Access-Control-Request-Method', 'GET');
    expect(response.status).toBe(204);
    expect(response.headers['access-control-allow-methods']).toBe('GET,HEAD');
  });

  test('a backend request carries no CORS headers', async () => {
    for (const send of [r => r.get('/api/v1/backend/pages'), r => r.post('/api/v1/backend/pages')]) {
      const response = await send(request(app())).set('Origin', ORIGIN);
      expect(response.headers['access-control-allow-origin']).toBeUndefined();
    }
  });

  test('the preflight of a backend request carries no CORS headers', async () => {
    const response = await request(app()).options('/api/v1/backend/pages')
      .set('Origin', ORIGIN).set('Access-Control-Request-Method', 'POST');
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
    expect(response.headers['access-control-allow-methods']).toBeUndefined();
  });

  test('a listed origin is named, with Vary: Origin', async () => {
    const response = await request(app({ CORS_ORIGINS: `https://www.example.org,${ORIGIN}` }))
      .get('/api/v1/query/news').set('Origin', ORIGIN);
    expect(response.headers['access-control-allow-origin']).toBe(ORIGIN);
    expect(response.headers.vary).toMatch(/Origin/);
  });

  test('an origin not listed gets the content without CORS headers', async () => {
    const response = await request(app({ CORS_ORIGINS: 'https://www.example.org' }))
      .get('/api/v1/query/news').set('Origin', 'https://other.example.com');
    expect(response.status).toBe(200);
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });

  test('with off no response carries CORS headers', async () => {
    const response = await request(app({ CORS_ORIGINS: 'off' })).get('/api/v1/query/news').set('Origin', ORIGIN);
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });
});
