/**
 * Functional test for error pages: the page the source names in the shared document `errors`,
 * else the error template of the set, at the requested address and with the error status.
 * The server under test runs with the example set (TEMPLATE_SET=examples/example-set), whose
 * manifest declares a default error template.
 */
import request from 'supertest';
import { v4 as uuidv4 } from 'uuid';
import { describe, test, expect, beforeAll, afterAll, afterEach } from '@jest/globals';
import { rootPage } from '../fixtures/test-pages.js';

const API_URL = process.env.API_URL || 'http://localhost:8080';
const API_KEY = process.env.API_KEY || 'test-api-key';

describe('Error pages', () => {
  const backend = (method, route) => request(API_URL)[method](`/api/v1/backend${route}`).set('X-Api-Key', API_KEY);
  const html = path => request(API_URL).get(path).set('Accept', 'text/html');
  const english = { id: uuidv4(), parent: rootPage.id, slug: `errors-en-${uuidv4()}`, name: 'English', locale: 'en-US' };
  const notFound = { id: uuidv4(), parent: rootPage.id, slug: `not-found-${uuidv4()}`, name: 'Seite nicht gefunden' };
  const notFoundEnglish = { id: uuidv4(), parent: english.id, slug: 'not-found', name: 'Page not found' };
  const unknown = () => `/unknown-${uuidv4()}`;

  beforeAll(async () => {
    if ((await backend('get', `/pages/${rootPage.id}`)).status === 404) {
      expect((await backend('post', '/pages').send(rootPage)).status).toBe(201);
    }
    for (const page of [english, notFound, notFoundEnglish]) {
      expect((await backend('post', '/pages').send(page)).status).toBe(201);
    }
  });

  afterEach(async () => {
    await backend('delete', '/shared/errors');
    await backend('delete', '/shared/errors?locale=en-US');
  });

  afterAll(async () => {
    for (const page of [notFoundEnglish, notFound, english]) {
      await backend('delete', `/pages/${page.id}`);
    }
  });

  test('without a named page, an unknown address answers 404 there with the error template of the set', async () => {
    const path = unknown();
    const response = await html(path);

    expect(response.status).toBe(404);
    expect(response.headers.location).toBeUndefined();
    expect(response.text).toContain('class="page error-page"');
    expect(response.text).toContain('<h1>404</h1>');
    expect(response.text).toContain('class="site-header"');
    expect(response.text).not.toContain('/api/v1');
  });

  test('a named page answers 404 at the unknown address, and 200 at its own address', async () => {
    expect((await backend('put', '/shared/errors').send({ 404: notFound.id })).status).toBe(201);

    const response = await html(unknown());
    expect(response.status).toBe(404);
    expect(response.text).toContain('<title>Seite nicht gefunden</title>');
    expect(response.text).not.toContain('error-page');

    const own = await html(`/${notFound.slug}`);
    expect(own.status).toBe(200);
    expect(own.text).toContain('<title>Seite nicht gefunden</title>');
  });

  test('below the English branch, the English errors document applies', async () => {
    expect((await backend('put', '/shared/errors').send({ 404: notFound.id })).status).toBe(201);
    expect((await backend('put', '/shared/errors?locale=en-US').send({ 404: notFoundEnglish.id })).status).toBe(201);

    const response = await html(`/${english.slug}/missing`);
    expect(response.status).toBe(404);
    expect(response.text).toContain('<html lang="en-US">');
    expect(response.text).toContain('<title>Page not found</title>');

    expect((await html(unknown())).text).toContain('<title>Seite nicht gefunden</title>');
  });

  test('a named page that is not stored leads to the error template of the set', async () => {
    expect((await backend('put', '/shared/errors').send({ 404: uuidv4() })).status).toBe(201);

    const response = await html(unknown());
    expect(response.status).toBe(404);
    expect(response.text).toContain('class="page error-page"');
  });

  test('an unknown page id requested as HTML answers 404 without internals', async () => {
    const response = await html(`/api/v1/pages/${uuidv4()}`);

    expect(response.status).toBe(404);
    expect(response.text).toContain('<h1>404</h1>');
    expect(response.text).not.toContain('Frontend Server');
    expect(response.text).not.toMatch(/at .+\(.+:\d+:\d+\)/);
  });

  test('JSON requests keep the JSON error', async () => {
    const response = await request(API_URL).get(unknown()).set('Accept', 'application/json');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: 'Page not found' });
  });

  test('error answers are not cached, also when they show a named page', async () => {
    expect((await backend('put', '/shared/errors').send({ 404: notFound.id })).status).toBe(201);
    const path = unknown();

    const first = await html(path);
    const second = await html(path);
    expect([first.status, second.status]).toEqual([404, 404]);
    expect([first.headers['x-cache'], second.headers['x-cache']]).toEqual(['MISS', 'MISS']);
  });
});
