/**
 * Unit tests for the error handler of the app
 */
import { describe, test, expect, jest } from '@jest/globals';
import express from 'express';
import request from 'supertest';
import { createErrorHandler } from '../../../src/middleware/errors.js';

const logger = { warn: jest.fn(), error: jest.fn() };

const appWith = route => {
  const app = express();
  app.use(express.json({ limit: '1kb' }));
  app.post('/route', route);
  app.use(createErrorHandler(logger));
  return app;
};

describe('Error handler', () => {
  test('an error thrown in a route is answered with 500 and no details', async () => {
    const response = await request(appWith(() => { throw new Error('secret detail'); })).post('/route').send({});

    expect(response.status).toBe(500);
    expect(response.body).toEqual({ error: 'Internal server error' });
    expect(response.headers['cache-control']).toBe('no-store');
    expect(logger.error).toHaveBeenCalled();
  });

  test('a body above the limit is answered with 413', async () => {
    const response = await request(appWith((req, res) => res.json({}))).post('/route').send({ text: 'x'.repeat(2048) });

    expect(response.status).toBe(413);
    expect(response.body.error).toMatch(/too large/);
    expect(response.headers['cache-control']).toBe('no-cache');
  });

  test('a body that is not JSON is answered with 400', async () => {
    const response = await request(appWith((req, res) => res.json({}))).post('/route').set('Content-Type', 'application/json').send('{ not json');

    expect(response.status).toBe(400);
    expect(typeof response.body.error).toBe('string');
  });
});
