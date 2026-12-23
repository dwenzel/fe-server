/**
 * Functional tests for endpoints of other systems. The server under test runs with
 * ENDPOINTS=probe=http://localhost:8099/data?source=probe and ENDPOINT_CACHE_LIFETIME=1; this test
 * starts the source on port 8099. Each test uses its own query, so answers kept from an earlier
 * run do not count.
 */
import http from 'node:http';
import request from 'supertest';
import { v4 as uuidv4 } from 'uuid';
import { describe, test, expect, beforeAll, afterAll } from '@jest/globals';

const API_URL = process.env.API_URL || 'http://localhost:8080';
const SOURCE_PORT = 8099;

describe('Endpoints', () => {
  let source;
  let received;
  let reply;

  const startSource = () => new Promise(resolve => {
    source = http.createServer((req, res) => {
      received.push({ url: req.url, headers: req.headers });
      reply(req, res);
    });
    source.listen(SOURCE_PORT, resolve);
  });
  const stopSource = () => new Promise(resolve => {
    source.closeAllConnections();
    source.close(resolve);
  });
  const json = (value) => (req, res) => res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(value));
  const get = path => request(API_URL).get(path);

  beforeAll(async () => {
    received = [];
    reply = json({ ok: true });
    await startSource();
  });

  afterAll(async () => {
    if (source.listening) {
      await stopSource();
    }
  });

  test('forwards the request with its query and keeps the answer', async () => {
    const run = uuidv4();
    reply = json({ jobs: [1, 2] });
    received = [];

    const first = await get(`/endpoints/probe?run=${run}&category=7`).set('Accept-Language', 'de').set('Cookie', 'session=secret');
    const second = await get(`/endpoints/probe?run=${run}&category=7`);

    expect(first.status).toBe(200);
    expect(first.body).toEqual({ jobs: [1, 2] });
    expect(first.headers['content-type']).toMatch(/^application\/json/);
    expect([first.headers['x-cache'], second.headers['x-cache']]).toEqual(['MISS', 'HIT']);
    expect(received.length).toBe(1);
    expect(received[0].url).toBe(`/data?source=probe&run=${run}&category=7`);
    expect(received[0].headers['accept-language']).toBe('de');
    expect(received[0].headers.cookie).toBeUndefined();
  });

  test('a large answer is compressed for clients that accept it, as it is sent and when kept', async () => {
    const jobs = Array.from({ length: 50 }, (_, index) => ({ id: index, title: `Project manager energy efficiency ${index}` }));
    reply = json({ jobs });
    const path = `/endpoints/probe?run=${uuidv4()}`;

    for (const cache of ['MISS', 'HIT']) {
      const response = await get(path).set('Accept-Encoding', 'gzip');
      expect(response.headers['x-cache']).toBe(cache);
      expect(response.headers['content-encoding']).toBe('gzip');
      expect(response.body).toEqual({ jobs });
    }
  });

  test('an unknown endpoint answers 404', async () => {
    const response = await get('/endpoints/unknown');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: 'Endpoint not found' });
  });

  test('an answer that is not JSON gives 502', async () => {
    reply = (req, res) => res.writeHead(200, { 'content-type': 'text/html' }).end('<html></html>');

    const response = await get(`/endpoints/probe?run=${uuidv4()}`);

    expect(response.status).toBe(502);
  });

  test('the last good answer is served while the source is down', async () => {
    const run = uuidv4();
    reply = json({ kept: true });
    expect((await get(`/endpoints/probe?run=${run}`)).body).toEqual({ kept: true });
    await stopSource();
    await new Promise(resolve => setTimeout(resolve, 1100));

    const response = await get(`/endpoints/probe?run=${run}`);

    expect(response.status).toBe(200);
    expect(response.headers['x-cache']).toBe('STALE');
    expect(response.body).toEqual({ kept: true });
    expect((await get(`/endpoints/probe?run=${uuidv4()}`)).status).toBe(502);
  });
});
