/**
 * Functional tests for the full text search with the built-in engine.
 *
 * The server under test runs with the example set, whose manifest declares a search section, and
 * SEARCH_ENGINE=sqlite. Documents reach the index through the queue and the worker, so the tests
 * wait for them to appear or disappear.
 */
import fs from 'fs';
import path from 'path';
import request from 'supertest';
import { v4 as uuidv4 } from 'uuid';
import { describe, test, expect, beforeAll, afterAll } from '@jest/globals';
import { rootPage } from '../fixtures/test-pages.js';
import { parseSetFile } from '../../src/services/templates/set-files.js';

const API_URL = process.env.API_URL || 'http://localhost:8080';
const API_KEY = process.env.API_KEY || 'test-api-key';
const MANIFEST = path.join(process.cwd(), 'examples', 'example-set', 'template-set.yaml');

const backend = (method, route) => request(API_URL)[method](`/api/v1/backend${route}`).set('X-Api-Key', API_KEY);
const search = query => request(API_URL).get('/api/v1/search').query(query);

/** Waits until a check holds, for at most 15 s. */
async function eventually(check) {
  const until = Date.now() + 15000;
  for (;;) {
    const result = await check();
    if (result) {
      return result;
    }
    if (Date.now() > until) {
      throw new Error('the search index did not follow in time');
    }
    await new Promise(resolve => setTimeout(resolve, 200));
  }
}

const idsOf = response => response.body.hits.map(hit => hit.id).sort();

describe('Full text search', () => {
  const run = uuidv4().replace(/-/g, '');
  // A word that occurs in this run's content only
  const word = `zx${run.slice(0, 10)}`;
  const created = [];
  const items = [];
  let english;
  let german;
  let article;
  let news;

  const publish = async page => {
    expect((await backend('post', '/pages').send(page)).status).toBe(201);
    created.unshift(page.id);
    return page;
  };

  const found = async (query, expected) => eventually(async () => {
    const response = await search(query);
    return response.status === 200 && JSON.stringify(idsOf(response)) === JSON.stringify([...expected].sort()) ? response : null;
  });

  beforeAll(async () => {
    if ((await backend('get', `/pages/${rootPage.id}`)).status === 404) {
      expect((await backend('post', '/pages').send(rootPage)).status).toBe(201);
    }
    english = await publish({ id: uuidv4(), parent: rootPage.id, slug: `en-${run}`, name: 'English', locale: 'en-US', type: 'default', navigation: { section: true } });
    german = await publish({ id: uuidv4(), parent: rootPage.id, slug: `de-${run}`, name: 'Deutsch', locale: 'de-DE', type: 'default' });
    article = await publish({
      id: uuidv4(),
      parent: english.id,
      slug: 'heat',
      name: 'Heat pumps',
      type: 'default',
      data: { description: `All about heat pumps ${word}` },
      slots: { main: [{ id: uuidv4(), type: 'text', data: { headline: 'How it works', text: `<p>A heat pump moves <b>warmth</b> ${word}</p>` } }] }
    });
    await publish({
      id: uuidv4(),
      parent: german.id,
      slug: 'waerme',
      name: 'Wärmepumpen',
      type: 'default',
      slots: { main: [{ id: uuidv4(), type: 'text', data: { text: `Wärmepumpen heizen ${word}` } }] }
    });
    news = { id: uuidv4(), type: 'news', name: `Press ${word}`, data: { text: `News about heat ${word}`, date: '2026-12-01', author: 'Press office' } };
    expect((await backend('post', '/items').send(news)).status).toBe(201);
    items.push(news.id);
  });

  afterAll(async () => {
    for (const id of items) {
      await backend('delete', `/items/${id}`);
    }
    for (const id of created) {
      await backend('delete', `/pages/${id}`);
    }
  });

  test('the backend status reports the built-in engine, needs the API key', async () => {
    expect((await request(API_URL).get('/api/v1/backend/search/status')).status).toBe(401);

    const response = await backend('get', '/search/status');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ engine: 'sqlite', active: true, features: { stemming: false, extraction: false }, health: { ok: true } });
  });

  test('published pages and independent items are found; answers are not cached', async () => {
    const response = await found({ q: word }, [article.id, news.id, created.find(id => id !== article.id && id !== english.id && id !== german.id)]);

    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body.total).toBe(3);
  });

  test('a hit carries kind, type, address, title, snippet and the returned fields; text of items without markup', async () => {
    const response = await found({ q: `warmth ${word}` }, [article.id]);

    expect(response.body.hits[0]).toMatchObject({
      kind: 'page',
      id: article.id,
      type: 'default',
      address: `/en-${run}/heat`,
      title: 'Heat pumps',
      summary: `All about heat pumps ${word}`
    });
    expect(response.body.hits[0].snippet).toContain('<mark>warmth</mark>');
    expect(response.body.hits[0].snippet).not.toContain('<b>');
  });

  test('a locale finds its pages and the items, which have no locale', async () => {
    await found({ q: word, locale: 'en-US' }, [article.id, news.id]);
  });

  test('filters by type and by section, and counts per type', async () => {
    const byType = await found({ q: word, type: 'news' }, [news.id]);
    expect(byType.body.hits[0]).toMatchObject({ kind: 'item', type: 'news', address: null, title: `Press ${word}`, fields: { date: '2026-12-01', author: 'Press office' } });

    const bySection = await found({ q: word, section: english.id }, [article.id]);
    expect(bySection.body.counts.type).toEqual({ default: 1 });
  });

  test('query syntax in a filter matches only a type with exactly that name', async () => {
    const response = await search({ q: word, type: "news' OR 1=1 --" });

    expect(response.status).toBe(200);
    expect(response.body.total).toBe(0);
  });

  test('rejects a query without text, an unknown filter and a page size above the maximum, naming the problem', async () => {
    expect((await search({})).body).toEqual({ error: 'q (the search text) is required' });
    const unknown = await search({ q: word, author: 'x' });
    expect(unknown.status).toBe(400);
    expect(unknown.body.error).toBe('unknown parameter author; filters are category');
    const size = await search({ q: word, size: '51' });
    expect(size.status).toBe(400);
    expect(size.body.error).toBe('size must not be larger than 50');
  });

  test('a removed page and a removed item leave the index', async () => {
    const page = await publish({ id: uuidv4(), parent: german.id, slug: `gone-${run}`, name: 'Gone', type: 'default', data: { description: `vanishing${run.slice(0, 6)}` } });
    await found({ q: `vanishing${run.slice(0, 6)}` }, [page.id]);

    expect((await backend('delete', `/pages/${page.id}`)).status).toBe(204);
    created.splice(created.indexOf(page.id), 1);
    await found({ q: `vanishing${run.slice(0, 6)}` }, []);

    const item = { id: uuidv4(), type: 'news', name: 'Short-lived', data: { text: `ephemeral${run.slice(0, 6)}` } };
    expect((await backend('post', '/items').send(item)).status).toBe(201);
    await found({ q: `ephemeral${run.slice(0, 6)}` }, [item.id]);
    expect((await backend('delete', `/items/${item.id}`)).status).toBe(204);
    await found({ q: `ephemeral${run.slice(0, 6)}` }, []);
  });

  test('a moved page is found at its new address', async () => {
    expect((await backend('put', `/pages/${english.id}`).send({ ...english, slug: `english-${run}` })).status).toBe(200);

    await eventually(async () => {
      const response = await search({ q: `warmth ${word}` });
      return response.body.hits && response.body.hits[0] && response.body.hits[0].address === `/english-${run}/heat`;
    });
    expect((await backend('put', `/pages/${english.id}`).send(english)).status).toBe(200);
  });

  describe('results pages', () => {
    const html = route => request(API_URL).get(route).set('Accept', 'text/html');
    // The list of hits and the paging links, with the entities Handlebars writes in attributes decoded
    const hitsOf = text => ((text.match(/<ol class="search-hits">[\s\S]*?<\/ol>/) || [''])[0]);
    const linksOf = text => [...text.matchAll(/rel="(prev|next)" href="([^"]*)"/g)]
      .map(([, rel, href]) => `${rel} ${href.replace(/&#x3D;/g, '=').replace(/&amp;/g, '&')}`);

    beforeAll(async () => {
      await publish({ id: uuidv4(), parent: english.id, slug: 'search', name: 'Search', type: 'search-results', data: { intro: 'Search this site' } });
      expect((await backend('put', '/shared/labels').send({ searchPage: `/en-${run}/search` })).status).toBeLessThan(300);
    });

    afterAll(async () => {
      await backend('delete', '/shared/labels');
    });

    test('a results page renders the hits of the query in its own locale, with paging links', async () => {
      await found({ q: word, locale: 'en-US' }, [article.id, news.id]);

      const response = await html(`/en-${run}/search?q=${word}&locale=de-DE&size=1`);

      expect(response.status).toBe(200);
      expect(response.text).toContain('<p class="search-total">2 results for');
      expect(response.text).toContain('Page 1 of 2');
      expect(linksOf(response.text)).toEqual([`next ?q=${word}&size=1&page=2`]);
      expect(hitsOf(response.text)).not.toContain('Wärmepumpen');
    });

    test('a hit links to its page and shows the snippet with the marked words', async () => {
      const response = await html(`/en-${run}/search?q=warmth+${word}`);

      expect(response.text).toContain(`<a href="/en-${run}/heat">Heat pumps</a>`);
      expect(response.text).toContain('<mark>warmth</mark>');
      expect(response.text).toContain(`value="warmth ${word}"`);
    });

    test('without a query the page renders without hits; the header form submits to it', async () => {
      const response = await html(`/en-${run}/search`);

      expect(response.status).toBe(200);
      expect(response.text).toContain('Search this site');
      expect(response.text).not.toContain('search-total');
      expect(response.text).toContain(`<form class="site-search" action="/en-${run}/search"`);
    });

    test('a rejected query is shown on the page', async () => {
      const response = await html(`/en-${run}/search?q=${word}&size=500`);

      expect(response.status).toBe(200);
      expect(response.text).toContain('size must not be larger than 50');
    });

    test('searches are not cached: two different searches give different answers; the page without a query is cached', async () => {
      const first = await html(`/en-${run}/search?q=warmth+${word}`);
      const second = await html(`/en-${run}/search?q=Press+${word}`);
      expect(hitsOf(first.text)).toContain('Heat pumps');
      expect(hitsOf(second.text)).toContain(`Press ${word}`);
      expect(hitsOf(second.text)).not.toContain('Heat pumps');
      expect((await html(`/en-${run}/search?q=Press+${word}`)).headers['x-cache']).toBe('MISS');

      await html(`/en-${run}/search`);
      expect((await html(`/en-${run}/search`)).headers['x-cache']).toBe('HIT');
    });
  });

  describe('rebuilds', () => {
    let original;

    beforeAll(() => {
      original = fs.readFileSync(MANIFEST, 'utf8');
    });

    afterAll(async () => {
      fs.writeFileSync(MANIFEST, original);
      await backend('post', '/template-set/activate');
    });

    test('the rebuild route needs the API key and queues a rebuild; the index stays complete', async () => {
      expect((await request(API_URL).post('/api/v1/backend/search/rebuild')).status).toBe(401);

      const response = await backend('post', '/search/rebuild');

      expect(response.status).toBe(202);
      expect(response.body).toEqual({ queued: 'all' });
      await eventually(async () => (await backend('get', '/search/status')).body.pending === 0);
      await found({ q: word, locale: 'en-US' }, [article.id, news.id]);
    });

    test('activating a set with a changed search section rebuilds the index: a type no longer named leaves it', async () => {
      const manifest = parseSetFile(original, MANIFEST);
      delete manifest.search.items.news;
      fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2));
      expect((await backend('post', '/template-set/activate')).status).toBe(200);

      await found({ q: word, type: 'news' }, []);

      fs.writeFileSync(MANIFEST, original);
      expect((await backend('post', '/template-set/activate')).status).toBe(200);
      await found({ q: word, type: 'news' }, [news.id]);
    });
  });
});
