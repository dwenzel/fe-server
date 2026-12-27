/**
 * Unit tests for the backend cache status route
 */
import express from 'express';
import request from 'supertest';
import { describe, test, expect } from '@jest/globals';
import { createCacheStatusRouter, cacheFigures } from '../../../src/routers/cacheStatusRouter.js';

const key = process.env.API_KEY || 'test-api-key';
const memory = { rss: 400, heapTotal: 300, heapUsed: 200, external: 10, arrayBuffers: 5 };

function app(sources) {
  const server = express();
  server.use('/api/v1/backend/cache', createCacheStatusRouter({ memoryUsage: () => memory, ...sources }));
  return server;
}

describe('Cache figures', () => {
  test('renames size and maxSize, keeps the other figures and adds the backend', () => {
    expect(cacheFigures('memory', { entries: 2, tags: 3, size: 120, maxSize: 1000, writes: 4, lastWrite: null }, 86400)).toEqual({
      backend: 'memory', entries: 2, tags: 3, bytes: 120, maxBytes: 1000, lifetime: 86400, writes: 4, lastWrite: null
    });
  });

  test("a cache's own lifetime wins over the given one", () => {
    expect(cacheFigures('memory', { entries: 0, tags: 0, size: 0, maxSize: 10, lifetime: 300 }, 86400).lifetime).toBe(300);
  });

  test('a backend without figures counts no bytes', () => {
    expect(cacheFigures('memory', { lifetime: 300 })).toEqual({ backend: 'memory', bytes: 0, maxBytes: null, lifetime: 300 });
  });

  test('a cache that is off is null', () => {
    expect(cacheFigures('memory', null, 86400)).toBeNull();
  });
});

describe('Cache status route', () => {
  test('answers the figures of both caches and the process memory', async () => {
    const page = { backend: 'memory', entries: 1, bytes: 10, maxBytes: 100, lifetime: 86400 };
    const endpoints = { backend: 'memory', entries: 2, bytes: 20, maxBytes: 100, lifetime: 300 };
    const res = await request(app({ pageCache: async () => page, endpointCache: async () => endpoints }))
      .get('/api/v1/backend/cache/status').set('X-Api-Key', key);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ page, endpoints, memory: { rss: 400, heapTotal: 300, heapUsed: 200, external: 10 } });
  });

  test('caches that are off are null', async () => {
    const res = await request(app({ pageCache: async () => null, endpointCache: async () => null }))
      .get('/api/v1/backend/cache/status').set('X-Api-Key', key);
    expect(res.status).toBe(200);
    expect(res.body.page).toBeNull();
    expect(res.body.endpoints).toBeNull();
  });

  test('refuses a request without the API key', async () => {
    const res = await request(app({ pageCache: async () => null, endpointCache: async () => null })).get('/api/v1/backend/cache/status');
    expect(res.status).toBe(401);
  });

  test('uses the process memory by default', async () => {
    const server = express();
    server.use('/c', createCacheStatusRouter({ pageCache: async () => null, endpointCache: async () => null }));
    const res = await request(server).get('/c/status').set('X-Api-Key', key);
    expect(Object.keys(res.body.memory)).toEqual(['rss', 'heapTotal', 'heapUsed', 'external']);
    expect(Number.isInteger(res.body.memory.rss)).toBe(true);
  });
});
