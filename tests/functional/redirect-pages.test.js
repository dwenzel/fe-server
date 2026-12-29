/**
 * Functional tests for redirect pages: a page with `redirect` answers its own address with a
 * redirect to its target; the pages below it are delivered as usual. The server under test runs
 * with the example set, whose main menu lists the pages below the root page.
 */
import request from 'supertest';
import { v4 as uuidv4 } from 'uuid';
import { describe, test, expect, beforeAll, afterAll } from '@jest/globals';
import { rootPage } from '../fixtures/test-pages.js';

const API_URL = process.env.API_URL || 'http://localhost:8080';
const API_KEY = process.env.API_KEY || 'test-api-key';

describe('Redirect pages', () => {
  const created = [];
  let careers;
  let about;
  let jobs;
  const backend = (method, route) => request(API_URL)[method](`/api/v1/backend${route}`).set('X-Api-Key', API_KEY);
  const html = path => request(API_URL).get(path).set('Accept', 'text/html').redirects(0);
  const json = path => request(API_URL).get(path).set('Accept', 'application/json').redirects(0);
  const publish = async page => {
    const exists = created.includes(page.id);
    const response = exists ? await backend('put', `/pages/${page.id}`).send(page) : await backend('post', '/pages').send(page);
    expect(response.status).toBe(exists ? 200 : 201);
    if (!exists) {
      created.push(page.id);
    }
  };

  beforeAll(async () => {
    if ((await backend('get', `/pages/${rootPage.id}`)).status === 404) {
      expect((await backend('post', '/pages').send(rootPage)).status).toBe(201);
    }
    careers = { id: uuidv4(), parent: rootPage.id, slug: `careers-${uuidv4()}`, name: 'Careers', metadata: { title: 'Careers' }, redirect: { firstChild: true } };
    jobs = { id: uuidv4(), parent: careers.id, slug: 'jobs', name: 'Jobs', navigation: { position: 2 } };
    about = { id: uuidv4(), parent: careers.id, slug: 'about', name: 'About', navigation: { position: 1, hidden: true } };
    for (const page of [careers, jobs, about]) {
      await publish(page);
    }
  });

  afterAll(async () => {
    for (const id of created.reverse()) {
      await backend('delete', `/pages/${id}`);
    }
  });

  test('the address answers 307 to the first child in menu order, the query string kept', async () => {
    const response = await html(`/${careers.slug}?ref=menu`);

    expect(response.status).toBe(307);
    expect(response.headers.location).toBe(`/${careers.slug}/about?ref=menu`);
    expect(response.headers['cache-control']).toBeDefined();
    expect(response.headers['x-cache']).not.toBe('HIT');
  });

  test('JSON requests get the same redirect; the page cache does not keep it', async () => {
    const first = await json(`/${careers.slug}`);
    const second = await json(`/${careers.slug}`);

    expect([first.status, first.headers.location]).toEqual([307, `/${careers.slug}/about`]);
    expect(second.status).toBe(307);
    expect(second.headers['x-cache']).not.toBe('HIT');
  });

  test('the pages below are delivered, and the backend gives the stored page with its redirect', async () => {
    const child = await json(`/${careers.slug}/jobs`);
    expect(child.status).toBe(200);
    expect(child.body.id).toBe(jobs.id);

    const stored = await backend('get', `/pages/${careers.id}`);
    expect(stored.status).toBe(200);
    expect(stored.body.redirect).toEqual({ firstChild: true });
  });

  test('menus link to the redirect page\'s own path', async () => {
    const response = await html(`/${careers.slug}/jobs`);

    expect(response.status).toBe(200);
    expect(response.text).toContain(`href="/${careers.slug}"`);
  });

  test('a page id and a status; the target follows publishes', async () => {
    const shortcut = { id: uuidv4(), parent: rootPage.id, slug: `shortcut-${uuidv4()}`, name: 'Shortcut', redirect: { page: jobs.id, status: 301 } };
    await publish(shortcut);

    let response = await html(`/${shortcut.slug}`);
    expect([response.status, response.headers.location]).toEqual([301, `/${careers.slug}/jobs`]);

    await publish({ ...jobs, slug: 'vacancies' });
    response = await html(`/${shortcut.slug}`);
    expect(response.headers.location).toBe(`/${careers.slug}/vacancies`);
    await publish(jobs);
  });

  test('an address as target, and 404 without a reachable target', async () => {
    const partner = { id: uuidv4(), parent: rootPage.id, slug: `partner-${uuidv4()}`, name: 'Partner', redirect: { url: 'https://partner.example.org/' } };
    const gone = { id: uuidv4(), parent: rootPage.id, slug: `gone-${uuidv4()}`, name: 'Gone', redirect: { page: uuidv4() } };
    await publish(partner);
    await publish(gone);

    const response = await html(`/${partner.slug}`);
    expect([response.status, response.headers.location]).toEqual([307, 'https://partner.example.org/']);
    expect((await html(`/${gone.slug}`)).status).toBe(404);
    expect((await json(`/${gone.slug}`)).status).toBe(404);
  });

  test('a chain of redirect pages is followed; a loop answers 404', async () => {
    const first = { id: uuidv4(), parent: rootPage.id, slug: `first-${uuidv4()}`, name: 'First', redirect: { page: careers.id } };
    const loopA = { id: uuidv4(), parent: rootPage.id, slug: `loop-a-${uuidv4()}`, name: 'Loop A' };
    const loopB = { id: uuidv4(), parent: rootPage.id, slug: `loop-b-${uuidv4()}`, name: 'Loop B', redirect: { page: loopA.id } };
    loopA.redirect = { page: loopB.id };
    for (const page of [first, loopA, loopB]) {
      await publish(page);
    }

    const response = await html(`/${first.slug}`);
    expect([response.status, response.headers.location]).toEqual([307, `/${careers.slug}/about`]);
    expect((await html(`/${loopA.slug}`)).status).toBe(404);
  });

  test('a redirect page with a type, data or slots is refused, naming each', async () => {
    const response = await backend('post', '/pages').send({ id: uuidv4(), parent: rootPage.id, slug: 'refused', name: 'Refused', redirect: { firstChild: true }, type: 'default', data: {} });

    expect(response.status).toBe(400);
    expect(response.body.violations.map(violation => violation.location)).toEqual(['/type', '/data']);
  });
});
