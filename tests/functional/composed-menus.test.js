/**
 * Functional test for list menus: the example set shows the list `footer` of the nearest page at
 * or above the current page. A top page carries a footer of a page reference with its own title,
 * a hidden page and a link; a section page below it carries a footer of its own.
 * The server under test runs with the example set (TEMPLATE_SET=examples/example-set).
 */
import request from 'supertest';
import { v4 as uuidv4 } from 'uuid';
import { describe, test, expect, beforeAll, afterAll } from '@jest/globals';
import { rootPage } from '../fixtures/test-pages.js';

const API_URL = process.env.API_URL || 'http://localhost:8080';
const API_KEY = process.env.API_KEY || 'test-api-key';

describe('List menus of the example set', () => {
  const backend = (method, route) => request(API_URL)[method](`/api/v1/backend${route}`).set('X-Api-Key', API_KEY);
  const slug = `lists-${uuidv4()}`;
  const ids = { top: uuidv4(), imprint: uuidv4(), press: uuidv4(), section: uuidv4(), inside: uuidv4(), terms: uuidv4() };
  const pages = [
    {
      id: ids.top, parent: rootPage.id, slug, name: 'Top',
      navigation: { menus: { footer: [
        { page: ids.press, title: 'Press' },
        { page: ids.imprint },
        { page: uuidv4() },
        { url: 'https://example.org/', title: 'Elsewhere' }
      ] } }
    },
    { id: ids.imprint, parent: ids.top, slug: 'imprint', name: 'Imprint', navigation: { hidden: true } },
    { id: ids.press, parent: ids.top, slug: 'press-area', name: 'Press area' },
    { id: ids.section, parent: ids.top, slug: 'project', name: 'Project', navigation: { section: true, menus: { footer: [{ page: ids.terms }] } } },
    { id: ids.inside, parent: ids.section, slug: 'inside', name: 'Inside' },
    { id: ids.terms, parent: ids.section, slug: 'terms', name: 'Terms', navigation: { hidden: true } }
  ];
  const footerMenu = async path => {
    const response = await request(API_URL).get(path).set('Accept', 'text/html');
    expect(response.status).toBe(200);
    const match = response.text.match(/<nav class="footer-menu">.*?<\/nav>/s);
    return match ? match[0] : null;
  };

  beforeAll(async () => {
    if ((await backend('get', `/pages/${rootPage.id}`)).status === 404) {
      expect((await backend('post', '/pages').send(rootPage)).status).toBe(201);
    }
    for (const page of pages) {
      expect((await backend('post', '/pages').send(page)).status).toBe(201);
    }
  });

  afterAll(async () => {
    for (const page of [...pages].reverse()) {
      await backend('delete', `/pages/${page.id}`);
    }
  });

  test('a page below the top page shows its footer: own title, hidden page, link; the missing page left out', async () => {
    expect(await footerMenu(`/${slug}/imprint`)).toBe('<nav class="footer-menu"><ul>'
      + `<li><a href="/${slug}/press-area">Press</a></li>`
      + `<li><a href="/${slug}/imprint" aria-current="page">Imprint</a></li>`
      + '<li><a href="https://example.org/" rel="external">Elsewhere</a></li>'
      + '</ul></nav>');
  });

  test('a page inside the section shows the section\'s footer', async () => {
    expect(await footerMenu(`/${slug}/project/inside`)).toBe(`<nav class="footer-menu"><ul><li><a href="/${slug}/project/terms">Terms</a></li></ul></nav>`);
  });

  test('a list is stored and delivered with its page; an invalid entry is named', async () => {
    expect((await backend('get', `/pages/${ids.section}`)).body.navigation.menus).toEqual({ footer: [{ page: ids.terms }] });

    const response = await backend('post', '/pages').send({ id: uuidv4(), parent: ids.top, slug: 'broken', navigation: { menus: { footer: [{ url: 'https://example.org/' }] } } });
    expect(response.status).toBe(400);
    expect(response.body.violations.map(v => v.location)).toEqual(['/navigation/menus/footer/0/title']);
  });

  test('a page outside every list shows no footer menu', async () => {
    expect(await footerMenu(`/${rootPage.slug}`)).toBeNull();
  });
});
