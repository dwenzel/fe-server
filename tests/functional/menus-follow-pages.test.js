/**
 * Functional test: menus follow every page write completed before a request, with the page tree
 * kept between requests. The example set's main menu lists the pages below the root.
 */
import request from 'supertest';
import { v4 as uuidv4 } from 'uuid';
import { describe, test, expect, beforeAll, afterAll } from '@jest/globals';
import { rootPage } from '../fixtures/test-pages.js';

const API_URL = process.env.API_URL || 'http://localhost:8080';
const API_KEY = process.env.API_KEY || 'test-api-key';

describe('Menus follow the stored pages', () => {
  const backend = (method, route) => request(API_URL)[method](`/api/v1/backend${route}`).set('X-Api-Key', API_KEY);
  const batch = entries => backend('post', '/batch').send({ entries });
  const mainMenu = async path => {
    const html = (await request(API_URL).get(path).set('Accept', 'text/html')).text;
    const menu = html.match(/<nav class="main-menu">([\s\S]*?)<\/nav>/);
    return menu ? menu[1] : '';
  };
  const slug = `follow-${uuidv4()}`;
  const page = { id: uuidv4(), parent: rootPage.id, slug, name: 'Follow', navigation: { title: 'Follow' } };
  const branch = { id: uuidv4(), parent: rootPage.id, slug: `branch-${uuidv4()}`, name: 'Branch', navigation: { title: 'Branch' } };
  const below = { id: uuidv4(), parent: branch.id, slug: 'below', name: 'Below' };

  beforeAll(async () => {
    if ((await backend('get', `/pages/${rootPage.id}`)).status === 404) {
      expect((await backend('post', '/pages').send(rootPage)).status).toBe(201);
    }
    // Warm the page tree
    await mainMenu('/');
  });

  afterAll(async () => {
    await batch([page, below, branch].map(entry => ({ action: 'remove', page: entry.id })));
  });

  test('a published page appears in the menu of the next request', async () => {
    expect(await mainMenu('/')).not.toContain(`href="/${slug}"`);

    await backend('post', '/pages').send(page);

    expect(await mainMenu('/')).toContain(`href="/${slug}"`);
  });

  test('a republished page shows its new title, and a hidden one is left out', async () => {
    await backend('put', `/pages/${page.id}`).send({ ...page, navigation: { title: 'Renamed' } });
    expect(await mainMenu('/')).toMatch(new RegExp(`href="/${slug}"[^>]*>Renamed<`));

    await backend('put', `/pages/${page.id}`).send({ ...page, navigation: { title: 'Renamed', hidden: true } });
    expect(await mainMenu('/')).not.toContain(`href="/${slug}"`);
  });

  test('pages removed in a batch leave the menu of the next request', async () => {
    await batch([branch, below].map(entry => ({ action: 'publish', page: entry })));
    expect(await mainMenu('/')).toContain(`href="/${branch.slug}"`);

    await batch([below, branch].map(entry => ({ action: 'remove', page: entry.id })));

    expect(await mainMenu('/')).not.toContain(`href="/${branch.slug}"`);
  });
});
