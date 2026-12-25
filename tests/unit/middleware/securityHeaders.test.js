/**
 * Security headers on every response; a route can replace one.
 */
import { describe, test, expect } from '@jest/globals';
import express from 'express';
import request from 'supertest';
import { createSecurityHeaders } from '../../../src/middleware/securityHeaders.js';
import { securityHeadersFrom } from '../../../src/config/security-headers.js';

function app(env = {}) {
  const application = express();
  application.disable('x-powered-by');
  const headers = createSecurityHeaders(securityHeadersFrom(env));
  if (headers) {
    application.use(headers);
  }
  application.get('/', (req, res) => res.type('html').send('<p>page</p>'));
  application.get('/own', (req, res) => res.set('X-Frame-Options', 'DENY').send('own'));
  return application;
}

describe('Security headers', () => {
  test('defaults', async () => {
    const response = await request(app()).get('/');
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(response.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(response.headers['strict-transport-security']).toBeUndefined();
    expect(response.headers['x-powered-by']).toBeUndefined();
  });

  test('also on a 404', async () => {
    const response = await request(app()).get('/missing');
    expect(response.status).toBe(404);
    expect(response.headers['x-frame-options']).toBe('SAMEORIGIN');
  });

  test('FRAME_OPTIONS=DENY and off', async () => {
    expect((await request(app({ FRAME_OPTIONS: 'DENY' })).get('/')).headers['x-frame-options']).toBe('DENY');
    const off = await request(app({ FRAME_OPTIONS: 'off' })).get('/');
    expect(off.headers['x-frame-options']).toBeUndefined();
    expect(off.headers['x-content-type-options']).toBe('nosniff');
  });

  test('HSTS_MAX_AGE', async () => {
    const response = await request(app({ HSTS_MAX_AGE: '31536000' })).get('/');
    expect(response.headers['strict-transport-security']).toBe('max-age=31536000');
  });

  test('SECURITY_HEADERS=off sends none of them', async () => {
    expect(createSecurityHeaders(securityHeadersFrom({ SECURITY_HEADERS: 'off' }))).toBeNull();
    const response = await request(app({ SECURITY_HEADERS: 'off', HSTS_MAX_AGE: '31536000' })).get('/');
    for (const name of ['x-content-type-options', 'referrer-policy', 'x-frame-options', 'strict-transport-security', 'x-powered-by']) {
      expect(response.headers[name]).toBeUndefined();
    }
  });

  test('a header set by the route is kept', async () => {
    expect((await request(app()).get('/own')).headers['x-frame-options']).toBe('DENY');
  });
});
