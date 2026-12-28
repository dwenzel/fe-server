/**
 * Functional test for the example set: a page that uses its layout, its nested templates, both
 * kinds of slot binding and a selection, rendered by type.
 * The server under test runs with the example set (TEMPLATE_SET=examples/example-set).
 */
import request from 'supertest';
import { v4 as uuidv4 } from 'uuid';
import { describe, test, expect, beforeAll, afterAll } from '@jest/globals';

const API_URL = process.env.API_URL || 'http://localhost:8080';
const API_KEY = process.env.API_KEY || 'test-api-key';

describe('Example set', () => {
  const backend = (method, route) => request(API_URL)[method](`/api/v1/backend${route}`).set('X-Api-Key', API_KEY);
  const category = `example-${uuidv4()}`;
  const picked = [
    { id: uuidv4(), type: 'text', data: { headline: 'First picked', date: '2027-03-12', text: 'A text that is long enough to be cut in the teaser', category } },
    { id: uuidv4(), type: 'text', data: { headline: 'Second picked', category } }
  ];
  const text = (headline, body) => ({ id: uuidv4(), type: 'text', data: { headline, text: body } });
  const panels = [text('Opening hours', 'Daily'), { id: uuidv4(), type: 'text', data: { text: 'Without a headline' } }];
  const page = {
    id: uuidv4(),
    slug: `example-${uuidv4()}`,
    name: 'Example page',
    metadata: { title: 'Example page' },
    data: { description: 'Uses every part of the example set' },
    slots: {
      main: [
        text('Welcome', 'Introduction'),
        {
          id: uuidv4(),
          type: 'two-columns',
          slots: { left: [text('Left one'), text('Left two')], right: [text('Right one'), text('Right two')] }
        },
        { id: uuidv4(), type: 'teaser-list', data: { headline: 'Related', entries: { pick: 'items', type: 'text', filter: [{ property: 'category', equals: category }], order: [{ property: 'headline', direction: 'asc' }] } } },
        { id: uuidv4(), type: 'accordion', slots: { panels } },
        { id: uuidv4(), type: 'teaser-list', data: { headline: 'Nothing related', entries: { pick: 'items', type: 'text', filter: [{ property: 'category', equals: `none-${category}` }] } } }
      ]
    }
  };
  let html;

  beforeAll(async () => {
    for (const item of picked) {
      expect((await backend('post', '/items').send(item)).status).toBe(201);
    }
    expect((await backend('post', '/pages').send(page)).status).toBe(201);
    const response = await request(API_URL).get(`/api/v1/pages/${page.id}`).set('Accept', 'text/html');
    expect(response.status).toBe(200);
    html = response.text.replace(/>\s+</g, '><').trim();
  });

  afterAll(async () => {
    await backend('delete', `/pages/${page.id}`);
    for (const item of picked) {
      await backend('delete', `/items/${item.id}`);
    }
  });

  test('the page template extends the base layout; blocks not supplied keep their default', () => {
    expect(html).toContain('<div class="site"><header class="site-header"><span class="site-name">Example set</span></header>');
    expect(html).toMatch(/<\/header><nav class="main-menu">.*?<\/nav>(<nav class="section-menu">.*?<\/nav>)?<main class="page">/);
    expect(html).toContain('</main><footer class="site-footer">Rendered with the example set</footer></div>');
    expect(html).toContain('<p class="page-description">Uses every part of the example set</p>');
  });

  test('templates in nested directories are used by handle', () => {
    expect(html).toContain('<div class="text"><h2 class="headline">Welcome</h2><p>Introduction</p></div>');
  });

  test('a slot bound as list and a slot bound as markup', () => {
    expect(html).toContain('<div class="column column-left">'
      + '<div class="column-entry"><div class="text"><h2 class="headline">Left one</h2></div></div>'
      + '<div class="column-entry"><div class="text"><h2 class="headline">Left two</h2></div></div></div>');
    expect(html).toContain('<div class="column column-right">'
      + '<div class="text"><h2 class="headline">Right one</h2></div><div class="text"><h2 class="headline">Right two</h2></div></div>');
  });

  test('list entries carry the values of the child that the binding names', () => {
    expect(html).toContain('<div class="accordion">'
      + `<details class="accordion-panel" id="panel-${panels[0].id}"><summary>Opening hours</summary><div class="text"><h2 class="headline">Opening hours</h2><p>Daily</p></div></details>`
      + `<details class="accordion-panel" id="panel-${panels[1].id}"><summary>More</summary><div class="text"><p>Without a headline</p></div></details>`
      + '</div>');
  });

  test('a selection is rendered by the template of its holder, with render and a variant suffix', () => {
    expect(html).toContain('<section class="teaser-list"><h2 class="headline">Related</h2>'
      + '<article class="teaser"><h3 class="headline">First picked</h3><time datetime="2027-03-12">12 March 2027</time><p>A text that is long enough to be cut in …</p></article>'
      + '<article class="teaser"><h3 class="headline">Second picked</h3></article></section>');
    expect(html).toContain('<section class="teaser-list"><h2 class="headline">Nothing related</h2><p class="teaser-list-empty">Nothing to show.</p></section>');
  });

  test('dates are formatted in the locale of the page, the data keeps the published value', async () => {
    const german = { ...page, id: uuidv4(), slug: `beispiel-${uuidv4()}`, locale: 'de-DE', slots: { main: [page.slots.main[2]].map(entry => ({ ...entry, id: uuidv4() })) } };
    expect((await backend('post', '/pages').send(german)).status).toBe(201);
    try {
      const response = await request(API_URL).get(`/api/v1/pages/${german.id}`).set('Accept', 'text/html');
      expect(response.text).toContain('<time datetime="2027-03-12">12 März 2027</time>');
      const data = await request(API_URL).get(`/api/v1/items/${picked[0].id}`).set('Accept', 'application/json');
      expect(data.body.data.date).toBe('2027-03-12');
    } finally {
      await backend('delete', `/pages/${german.id}`);
    }
  });

  test('the shell loads the styles and scripts of the set', () => {
    expect(html).toMatch(/<link rel="stylesheet" href="\/assets\/[0-9a-f]{10}\/css\/example\.css">/);
    expect(html).toMatch(/<script src="\/assets\/[0-9a-f]{10}\/js\/example\.js"><\/script>/);
  });
});
