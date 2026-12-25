/**
 * Unit tests for the target guard
 */
import { describe, test, expect } from '@jest/globals';
import express from 'express';
import request from 'supertest';
import { createTargetGuard } from '../../../src/middleware/target.js';
import { useAuthFailureLimiter, validateApiKey } from '../../../src/middleware/auth.js';
import { createAuthFailureLimiter } from '../../../src/middleware/authFailureLimiter.js';

const KEY = process.env.API_KEY;

const appFor = name => {
  const app = express();
  app.use(express.json());
  app.use(createTargetGuard(name));
  app.all('/write', (req, res) => res.status(201).json({ applied: true }));
  return app;
};

describe('Target guard', () => {
  test('a write stating this target is processed', async () => {
    const response = await request(appFor('production')).post('/write').set('X-Api-Key', KEY).set('X-Target', 'production').send({});
    expect(response.status).toBe(201);
  });

  test('a write stating no target is processed', async () => {
    const response = await request(appFor('production')).put('/write').set('X-Api-Key', KEY).send({});
    expect(response.status).toBe(201);
  });

  test('a write stating another target is refused with 409 and names both', async () => {
    const response = await request(appFor('production')).post('/write').set('X-Api-Key', KEY).set('X-Target', 'preview').send({});
    expect(response.status).toBe(409);
    expect(response.body.target).toBe('production');
    expect(response.body.error).toMatch(/target "production"; the request is meant for "preview"/);
  });

  test('a removal stating another target is refused as well', async () => {
    const response = await request(appFor('production')).delete('/write').set('X-Api-Key', KEY).set('X-Target', 'preview');
    expect(response.status).toBe(409);
  });

  test('a server without a name refuses every write that states a target', async () => {
    const response = await request(appFor(null)).post('/write').set('X-Api-Key', KEY).set('X-Target', 'production').send({});
    expect(response.status).toBe(409);
    expect(response.body.target).toBeNull();
    expect(response.body.error).toMatch(/no target name \(TARGET_NAME\)/);
  });

  test('reads and requests without a valid key pass to the route', async () => {
    expect((await request(appFor('production')).get('/write').set('X-Target', 'preview')).status).toBe(201);
    expect((await request(appFor('production')).post('/write').set('X-Api-Key', 'wrong').set('X-Target', 'preview').send({})).status).toBe(201);
  });

  test('a blocked address is passed to the route without its key being compared', async () => {
    const app = express();
    app.use(createTargetGuard('production'));
    app.all('/write', validateApiKey, (req, res) => res.status(201).json({ applied: true }));
    try {
      useAuthFailureLimiter(createAuthFailureLimiter({ limit: 1, window: 30 }));
      expect((await request(app).post('/write').set('X-Api-Key', 'wrong')).status).toBe(401);
      const response = await request(app).post('/write').set('X-Api-Key', KEY).set('X-Target', 'preview');
      expect(response.status).toBe(429);
    } finally {
      useAuthFailureLimiter(null);
    }
  });
});
