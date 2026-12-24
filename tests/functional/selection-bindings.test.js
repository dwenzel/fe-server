/**
 * Functional test for selection bindings: the example set's page-teasers type hands picked pages to
 * a template that reads its own keys (one page as `featured`, the others as `cards`), while the
 * JSON delivery keeps the selections unshaped.
 * The server under test runs with the example set (TEMPLATE_SET=examples/example-set).
 */
import request from 'supertest';
import { v4 as uuidv4 } from 'uuid';
import { describe, test, expect, beforeAll, afterAll } from '@jest/globals';

const API_URL = process.env.API_URL || 'http://localhost:8080';
const API_KEY = process.env.API_KEY || 'test-api-key';

describe('Selection bindings', () => {
  const backend = (method, route) => request(API_URL)[method](`/api/v1/backend${route}`).set('X-Api-Key', API_KEY);
  const picked = ['Alpha', 'Beta', 'Gamma'].map(name => ({
    id: uuidv4(),
    slug: `bound-${name.toLowerCase()}-${uuidv4()}`,
    name,
    type: 'list',
    metadata: { title: `${name} page` },
    data: { description: `About ${name}`, date: '2027-03-12' }
  }));
  const teasers = {
    id: uuidv4(),
    type: 'page-teasers',
    data: {
      lead: { pick: 'pages', ids: [picked[0].id] },
      pages: { pick: 'pages', ids: [picked[2].id, picked[1].id] }
    }
  };
  const nothingPicked = { id: uuidv4(), type: 'page-teasers', data: { lead: { pick: 'pages', ids: [uuidv4()] }, pages: { pick: 'pages', ids: [uuidv4()] } } };
  const page = {
    id: uuidv4(),
    slug: `bound-${uuidv4()}`,
    name: 'Bound selections',
    metadata: { title: 'Bound selections' },
    slots: { main: [teasers, nothingPicked] }
  };
  let html;

  beforeAll(async () => {
    for (const each of picked) {
      expect((await backend('post', '/pages').send(each)).status).toBe(201);
    }
    expect((await backend('post', '/pages').send(page)).status).toBe(201);
    const response = await request(API_URL).get(`/api/v1/pages/${page.id}`).set('Accept', 'text/html');
    expect(response.status).toBe(200);
    html = response.text.replace(/>\s+</g, '><').trim();
  });

  afterAll(async () => {
    await backend('delete', `/pages/${page.id}`);
    for (const each of picked) {
      await backend('delete', `/pages/${each.id}`);
    }
  });

  test('one picked page reaches the template as an object under its key, shaped by the entry values', () => {
    expect(html).toContain('<div class="page-teasers-featured"><article class="teaser"><h3');
    expect(html).toMatch(/<div class="page-teasers-featured"><article class="teaser">.*Alpha page.*<p>About Alpha<\/p><\/article><\/div>/);
  });

  test('a list of picked pages reaches the template under its key, each entry from the page data with headline and url', () => {
    const cards = [...html.matchAll(/<a class="page-teasers-card" href="([^"]+)"><article class="teaser">(.*?)<\/article><\/a>/g)];

    expect(cards.map(card => card[1])).toEqual([`/${picked[2].slug}`, `/${picked[1].slug}`]);
    expect(cards[0][2]).toContain('Gamma page');
    expect(cards[0][2]).toContain('<time datetime="2027-03-12">');
    expect(cards[1][2]).toContain('Beta page');
  });

  test('when nothing is picked, the template gets no featured page and no cards', () => {
    expect(html).toContain('<section class="page-teasers"></section>');
  });

  test('the JSON delivery holds the selections unshaped', async () => {
    const response = await request(API_URL).get(`/api/v1/pages/${page.id}`).set('Accept', 'application/json');

    expect(response.status).toBe(200);
    const item = response.body.slots.main[0];
    expect(item.data.lead).toEqual(teasers.data.lead);
    expect(item.data).not.toHaveProperty('featured');
    expect(item.selected.lead.entries.map(entry => entry.id)).toEqual([picked[0].id]);
    expect(item.selected.pages.entries.map(entry => entry.id)).toEqual([picked[2].id, picked[1].id]);
    expect(item.selected.pages.entries[0]).toMatchObject({ type: 'list', data: picked[2].data, path: `/${picked[2].slug}` });
  });
});
