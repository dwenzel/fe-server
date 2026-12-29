/**
 * Functional tests for record pages. The server under test runs with the example set, whose page
 * type job-ad is a record page of the endpoint jobs, with
 * ENDPOINTS=...,jobs=http://localhost:8099/data?source=jobs and ENDPOINT_CACHE_LIFETIME=1; this
 * test starts the source on port 8099. The source always gives the same jobs, so an answer kept
 * from an earlier test does not change the results.
 */
import http from 'node:http';
import request from 'supertest';
import { v4 as uuidv4 } from 'uuid';
import { describe, test, expect, beforeAll, afterAll } from '@jest/globals';
import { rootPage } from '../fixtures/test-pages.js';

const API_URL = process.env.API_URL || 'http://localhost:8080';
const API_KEY = process.env.API_KEY || 'test-api-key';
const SOURCE_PORT = 8099;
const JOBS = { count: 2, data: [{ id: 48229445, title: 'Energy consultant', location: 'Berlin' }, { id: 7, title: 'Project manager' }] };

describe('Record pages', () => {
  let source;
  let received;
  let ad;
  const backend = (method, route) => request(API_URL)[method](`/api/v1/backend${route}`).set('X-Api-Key', API_KEY);
  const html = path => request(API_URL).get(path).set('Accept', 'text/html');
  const json = path => request(API_URL).get(path).set('Accept', 'application/json');
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

  beforeAll(async () => {
    received = [];
    source = http.createServer((req, res) => {
      received.push({ url: req.url, headers: req.headers });
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(JOBS));
    });
    await new Promise(resolve => source.listen(SOURCE_PORT, resolve));
    if ((await backend('get', `/pages/${rootPage.id}`)).status === 404) {
      expect((await backend('post', '/pages').send(rootPage)).status).toBe(201);
    }
    ad = { id: uuidv4(), parent: rootPage.id, slug: `ad-${uuidv4()}`, name: 'Job ad', type: 'job-ad', data: { description: 'All jobs' } };
    expect((await backend('post', '/pages').send(ad)).status).toBe(201);
  });

  afterAll(async () => {
    await backend('delete', `/pages/${ad.id}`);
    source.closeAllConnections();
    await new Promise(resolve => source.close(resolve));
  });

  test('a record address renders the record page with the record', async () => {
    const response = await html(`/${ad.slug}/job/energy-consultant-48229445`).set('Accept-Language', 'de').set('Cookie', 'session=secret');

    expect(response.status).toBe(200);
    expect(response.text).toContain('<title>Energy consultant | Job ad</title>');
    expect(response.text).toContain('<h2 class="job-title">Energy consultant</h2>');
    expect(response.text).toContain('data-job-id="48229445"');
    expect(response.text).not.toContain('All jobs');
    // The source is asked with the declared query only, and without the visitor's cookies
    const asked = received.filter(entry => entry.url === '/data?source=jobs');
    expect(asked.length).toBeGreaterThanOrEqual(1);
    expect(asked[0].headers.cookie).toBeUndefined();
  });

  test('the page at its own address has no record', async () => {
    const response = await html(`/${ad.slug}`);

    expect(response.status).toBe(200);
    expect(response.text).toContain('All jobs');
    expect(response.text).not.toContain('job-title');
  });

  test('as JSON, the page with the record', async () => {
    const response = await json(`/${ad.slug}/job/project-manager-7`);

    expect(response.status).toBe(200);
    expect(response.body.id).toBe(ad.id);
    expect(response.body.record).toEqual({ id: 7, title: 'Project manager', key: '7' });
  });

  test('addresses that name no record answer 404', async () => {
    for (const path of ['/job/unknown-1', '/position/project-manager-7', '/job/project-manager', '/job/project-manager-7/apply', '/job/a%20b-7']) {
      expect([path, (await html(`/${ad.slug}${path}`)).status]).toEqual([path, 404]);
    }
  });

  test('a record address is kept no longer than the endpoint answer', async () => {
    const path = `/${ad.slug}/job/project-manager-7`;
    await wait(1100);

    // The endpoint answer is past its lifetime of one second: rendered, but not kept
    const stale = await html(path);
    expect(stale.status).toBe(200);
    expect(stale.headers['x-cache']).toBe('MISS');
    expect(stale.headers['cache-control']).toMatch(/no-cache|max-age=[01]\b/);
    expect((await html(path)).headers['x-cache']).toBe('MISS');
  });
});
