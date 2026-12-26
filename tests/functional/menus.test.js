/**
 * Functional test for menus: the example set declares a main menu from the root, and a section menu
 * and a breadcrumb that start at the section of the current page; the breadcrumb skips hidden pages. A section with pages on three levels, one of them hidden, is
 * published and a page inside it rendered.
 * The server under test runs with the example set (TEMPLATE_SET=examples/example-set).
 */
import request from 'supertest';
import { v4 as uuidv4 } from 'uuid';
import { describe, test, expect, beforeAll, afterAll } from '@jest/globals';
import { rootPage } from '../fixtures/test-pages.js';

const API_URL = process.env.API_URL || 'http://localhost:8080';
const API_KEY = process.env.API_KEY || 'test-api-key';

describe('Menus of the example set', () => {
  const backend = (method, route) => request(API_URL)[method](`/api/v1/backend${route}`).set('X-Api-Key', API_KEY);
  const slug = `menus-${uuidv4()}`;
  const section = { id: uuidv4(), parent: rootPage.id, slug, name: 'Section', navigation: { section: true } };
  const first = { id: uuidv4(), parent: section.id, slug: 'first', name: 'First', navigation: { position: 2 } };
  const second = { id: uuidv4(), parent: section.id, slug: 'second', name: 'Second page', navigation: { position: 1, title: 'Second' } };
  const hidden = { id: uuidv4(), parent: section.id, slug: 'hidden', name: 'Hidden', navigation: { hidden: true } };
  const deep = { id: uuidv4(), parent: first.id, slug: 'deep', name: 'Deep', metadata: { title: 'Deep page' } };
  const belowHidden = { id: uuidv4(), parent: hidden.id, slug: 'below', name: 'Below hidden' };
  const created = [section, first, second, hidden, deep, belowHidden];
  const html = async (path) => {
    const response = await request(API_URL).get(path).set('Accept', 'text/html');
    expect(response.status).toBe(200);
    return response.text.replace(/>\s+</g, '><').trim();
  };

  beforeAll(async () => {
    if ((await backend('get', `/pages/${rootPage.id}`)).status === 404) {
      expect((await backend('post', '/pages').send(rootPage)).status).toBe(201);
    }
    for (const page of created) {
      expect((await backend('post', '/pages').send(page)).status).toBe(201);
    }
  });

  afterAll(async () => {
    for (const page of [...created].reverse()) {
      await backend('delete', `/pages/${page.id}`);
    }
  });

  test('the main menu lists the first level below the root and marks the section as active', async () => {
    expect(await html(`/${slug}/first/deep`)).toMatch(new RegExp(`<nav class="main-menu"><ul>.*<li class="active"><a href="/${slug}">Section</a></li>.*</ul></nav>`));
  });

  test('the section menu lists the section\'s pages by position, without the hidden one, and marks the way to the page', async () => {
    const page = await html(`/${slug}/first/deep`);

    expect(page).toContain('<nav class="section-menu"><ul>'
      + `<li><a href="/${slug}/second">Second</a></li>`
      + `<li class="active"><a href="/${slug}/first">First</a>`
      + `<ul class="sub-menu"><li class="active"><a href="/${slug}/first/deep" aria-current="page">Deep page</a></li></ul></li>`
      + '</ul></nav>');
    expect(page).not.toContain('>Hidden<');
  });

  test('the breadcrumb runs from the section to the page, and skips a hidden page (hidden: skip)', async () => {
    expect(await html(`/${slug}/first/deep`)).toContain('<nav class="breadcrumb">'
      + `<a href="/${slug}">Section</a><a href="/${slug}/first">First</a><a href="/${slug}/first/deep" aria-current="page">Deep page</a></nav>`);
    expect(await html(`/${slug}/hidden/below`)).toContain('<nav class="breadcrumb">'
      + `<a href="/${slug}">Section</a><a href="/${slug}/hidden/below" aria-current="page">Below hidden</a></nav>`);
    const hiddenPage = await html(`/${slug}/hidden`);
    expect(hiddenPage).toContain(`<nav class="breadcrumb"><a href="/${slug}">Section</a></nav>`);
    expect(hiddenPage).not.toContain('<a href="/' + slug + '/hidden" aria-current="page">');
  });
});
