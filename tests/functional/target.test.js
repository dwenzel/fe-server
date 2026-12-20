/**
 * Functional test for the target identity: the version endpoint names the target, and a write
 * stating another target is refused with 409 and applies nothing.
 */
import request from 'supertest';
import { v4 as uuidv4 } from 'uuid';
import { describe, test, expect, beforeAll } from '@jest/globals';

const API_URL = process.env.API_URL || 'http://localhost:8080';
const API_KEY = process.env.API_KEY || 'test-api-key';

describe('Target identity', () => {
  let target;
  const backend = (method, route) => request(API_URL)[method](`/api/v1/backend${route}`).set('X-Api-Key', API_KEY);
  const item = () => ({ id: uuidv4(), type: 'text', data: { text: 'target test' } });

  beforeAll(async () => {
    const response = await request(API_URL).get('/api/v1/version');
    expect(response.body).toHaveProperty('target');
    target = response.body.target;
  });

  test('a batch stating another target is refused as a whole and applies nothing', async () => {
    const entries = [item(), item()].map(entry => ({ action: 'publish', item: entry }));

    const response = await backend('post', '/batch').set('X-Target', `not-${target}`).send({ entries });

    expect(response.status).toBe(409);
    expect(response.body.target).toBe(target);
    for (const entry of entries) {
      expect((await backend('get', `/items/${entry.item.id}`)).status).toBe(404);
    }
  });

  test('a single publication stating another target is refused', async () => {
    const response = await backend('post', '/items').set('X-Target', `not-${target}`).send(item());
    expect(response.status).toBe(409);
  });

  test('a publication stating no target is processed', async () => {
    const published = item();
    expect((await backend('post', '/items').send(published)).status).toBe(201);
    await backend('delete', `/items/${published.id}`);
  });

  test('a publication stating this target is processed, if the server has a name', async () => {
    const published = item();
    const response = await backend('post', '/items').set('X-Target', target === null ? 'any' : target).send(published);
    expect(response.status).toBe(target === null ? 409 : 201);
    await backend('delete', `/items/${published.id}`);
  });
});
