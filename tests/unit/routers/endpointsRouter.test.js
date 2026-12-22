/**
 * Unit tests for the endpoints router
 */
import express from 'express';
import request from 'supertest';
import { describe, test, expect } from '@jest/globals';
import { createEndpointsRouter } from '../../../src/routers/endpointsRouter.js';

/** A stand-in proxy that knows the endpoint "jobs" and records its calls. */
function stubProxy(answer) {
  const calls = [];
  return {
    calls,
    has: name => name === 'jobs',
    answer: async (name, rawQuery, headers) => {
      calls.push({ name, rawQuery, headers });
      return answer;
    }
  };
}

const appWith = (proxy) => {
  const app = express();
  app.use(createEndpointsRouter(proxy));
  app.use((req, res) => res.status(200).type('text').send('next'));
  return app;
};

describe('Endpoints router', () => {
  test('answers a configured endpoint with the answer, its status, content type and X-Cache', async () => {
    const proxy = stubProxy({ status: 200, body: Buffer.from('{"jobs":1}'), contentType: 'application/json; charset=utf-8', cache: 'HIT' });

    const response = await request(appWith(proxy)).get('/endpoints/jobs?category=7&q=a%20b').set('Accept-Language', 'de');

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toBe('application/json; charset=utf-8');
    expect(response.headers['x-cache']).toBe('HIT');
    expect(response.body).toEqual({ jobs: 1 });
    expect(proxy.calls[0]).toEqual(expect.objectContaining({ name: 'jobs', rawQuery: 'category=7&q=a%20b' }));
    expect(proxy.calls[0].headers['accept-language']).toBe('de');
  });

  test('passes on the status and message of a failure', async () => {
    const response = await request(appWith(stubProxy({ status: 504, error: 'The source did not answer in time', cache: 'MISS' }))).get('/endpoints/jobs');

    expect(response.status).toBe(504);
    expect(response.body).toEqual({ error: 'The source did not answer in time' });
  });

  test('an unknown name under the prefix answers 404 without asking a source', async () => {
    const proxy = stubProxy({});
    const response = await request(appWith(proxy)).get('/endpoints/unknown');

    expect(response.status).toBe(404);
    expect(proxy.calls).toEqual([]);
  });

  test('other paths, other methods and a server without endpoints pass on', async () => {
    const proxy = stubProxy({});
    expect((await request(appWith(proxy)).get('/about')).text).toBe('next');
    expect((await request(appWith(proxy)).post('/endpoints/jobs')).text).toBe('next');
    expect((await request(appWith(null)).get('/endpoints/jobs')).text).toBe('next');
    expect(proxy.calls).toEqual([]);
  });

  test('HEAD is answered like GET', async () => {
    const response = await request(appWith(stubProxy({ status: 200, body: Buffer.from('{}'), contentType: 'application/json', cache: 'MISS' }))).head('/endpoints/jobs');

    expect(response.status).toBe(200);
    expect(response.headers['x-cache']).toBe('MISS');
  });
});
