/**
 * Security headers on the test server (default settings): a delivered page, the version
 * endpoint and an uploaded SVG carry them, and no response names the framework.
 */
import { createHash } from 'node:crypto';
import request from 'supertest';
import { v4 as uuidv4 } from 'uuid';
import { describe, test, expect } from '@jest/globals';

const API_URL = process.env.API_URL || 'http://localhost:8080';
const API_KEY = process.env.API_KEY || 'test-api-key';
const backend = (method, route) => request(API_URL)[method](`/api/v1/backend${route}`).set('X-Api-Key', API_KEY);

const expectDefaults = (response) => {
  expect(response.headers['x-content-type-options']).toBe('nosniff');
  expect(response.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
  expect(response.headers['x-frame-options']).toBe('SAMEORIGIN');
  expect(response.headers['strict-transport-security']).toBeUndefined();
  expect(response.headers['x-powered-by']).toBeUndefined();
};

describe('Security headers', () => {
  test('a delivered page', async () => {
    const id = uuidv4();
    const page = { id, slug: `security-headers-${id}`, name: 'Security headers', metadata: { title: 'Security headers' }, data: { description: 'Headers check' } };
    expect((await backend('post', '/pages').send(page)).status).toBe(201);
    const response = await request(API_URL).get(`/api/v1/pages/${id}`).set('Accept', 'text/html');
    expect(response.status).toBe(200);
    expectDefaults(response);
    await backend('delete', `/pages/${id}`);
  });

  test('the version endpoint', async () => {
    const response = await request(API_URL).get('/api/v1/version');
    expect(response.status).toBe(200);
    expectDefaults(response);
  });

  test('an uploaded SVG keeps its own policy', async () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg"><title>${uuidv4()}</title></svg>`;
    const digest = createHash('sha256').update(svg).digest('hex');
    const uploaded = await backend('put', `/files/${digest}`).set('Content-Type', 'image/svg+xml').send(Buffer.from(svg));
    expect([200, 201]).toContain(uploaded.status);
    const response = await request(API_URL).get(`/files/${digest}/check.svg`);
    expect(response.status).toBe(200);
    expect(response.headers['content-security-policy']).toMatch(/^default-src 'none'.*sandbox$/);
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-powered-by']).toBeUndefined();
  });
});
