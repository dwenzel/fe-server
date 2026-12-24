/**
 * Functional test: a write removes only the cached pages that depend on it.
 *
 * The server under test runs with the example set and the cache on (the default). The set shows a
 * main menu of the pages below the root, a section menu, a breadcrumb from the section, a footer
 * list menu and the shared document `labels` on every page.
 *
 * Every page is created in beforeAll, as creating a page changes the tree and empties the cache.
 */
import request from 'supertest';
import { v4 as uuidv4 } from 'uuid';
import { describe, test, expect, beforeAll, afterAll } from '@jest/globals';
import { rootPage } from '../fixtures/test-pages.js';

const API_URL = process.env.API_URL || 'http://localhost:8080';
const API_KEY = process.env.API_KEY || 'test-api-key';

describe('Page cache: writes remove the pages that depend on them', () => {
  const backend = (method, route) => request(API_URL)[method](`/api/v1/backend${route}`).set('X-Api-Key', API_KEY);
  const html = path => request(API_URL).get(path).set('Accept', 'text/html');
  const json = path => request(API_URL).get(path).set('Accept', 'application/json');
  const cacheOf = async path => (await html(path)).headers['x-cache'];
  /** Requests each path until it is served from the cache. */
  const warm = async (...paths) => {
    for (const path of paths) {
      await html(path);
      expect([path, await cacheOf(path)]).toEqual([path, 'HIT']);
    }
  };
  const replacePage = async page => expect((await backend('put', `/pages/${page.id}`).send(page)).status).toBe(200);
  const replaceItem = async item => expect((await backend('put', `/items/${item.id}`).send(item)).status).toBe(200);

  const pages = [];
  const items = [];
  const page = (fields) => {
    const created = { id: uuidv4(), ...fields };
    pages.push(created);
    return created;
  };
  const item = (fields) => {
    const created = { id: uuidv4(), ...fields };
    items.push(created);
    return created;
  };
  const pathOf = (...parts) => `/${parts.map(part => part.slug).join('/')}`;

  // Two sections below the root, and two of another locale each
  const a = page({ parent: rootPage.id, slug: `deps-a-${uuidv4()}`, name: 'Section A', navigation: { title: 'Section A', section: true } });
  const one = page({ parent: a.id, slug: 'one', name: 'One', navigation: { title: 'One' }, data: { description: 'first' } });
  const two = page({ parent: a.id, slug: 'two', name: 'Two', navigation: { title: 'Two' } });
  const b = page({ parent: rootPage.id, slug: `deps-b-${uuidv4()}`, name: 'Section B', navigation: { title: 'Section B', section: true } });
  const three = page({ parent: b.id, slug: 'three', name: 'Three', navigation: { title: 'Three' }, type: 'list', data: { description: 'listed' } });
  const four = page({ parent: b.id, slug: 'four', name: 'Four', data: { description: 'joins' } });
  const otherList = page({ parent: a.id, slug: 'other-list', name: 'Other list', type: 'list', data: { description: 'not listed' } });
  const footer = page({ parent: a.id, slug: 'footer', name: 'Footer', navigation: { menus: { footer: [{ page: three.id }] } } });
  const german = page({ parent: rootPage.id, slug: `deps-de-${uuidv4()}`, name: 'Deutsch', locale: 'de-DE', navigation: { section: true } });
  const germanChild = page({ parent: german.id, slug: 'kind', name: 'Kind' });
  const english = page({ parent: rootPage.id, slug: `deps-en-${uuidv4()}`, name: 'English', locale: 'en-US', navigation: { section: true } });
  const englishChild = page({ parent: english.id, slug: 'child', name: 'Child' });

  // Items, and pages of section B that show them or other pages
  const eventType = 'event';
  const news = item({ type: 'news', data: { author: 'Ada', email: 'ada@example.org' } });
  const text = item({ type: 'text', data: { headline: 'Dated', text: 'A text', date: '2027-03-01' } });
  const otherText = item({ type: 'text', data: { headline: 'Other', text: 'Not listed' } });
  const events = page({
    parent: b.id,
    slug: 'events',
    name: 'Events',
    slots: { main: [{ id: uuidv4(), type: 'collection', data: { selection: { pick: 'items', type: eventType, filter: [{ property: 'location', equals: `deps-${a.slug}` }] } } }] }
  });
  const referencing = page({ parent: b.id, slug: 'referencing', name: 'Referencing', slots: { main: [{ ref: news.id }] } });
  const dated = page({
    parent: b.id,
    slug: 'dated',
    name: 'Dated',
    slots: { main: [{ id: uuidv4(), type: 'teaser-list', data: { entries: { pick: 'items', type: 'text', ids: [text.id] } } }] }
  });
  const pagesById = page({
    parent: b.id,
    slug: 'by-id',
    name: 'By id',
    slots: { main: [{ id: uuidv4(), type: 'collection', data: { selection: { pick: 'pages', ids: [three.id] } } }] }
  });
  const pagesByType = page({
    parent: b.id,
    slug: 'by-type',
    name: 'By type',
    slots: { main: [{ id: uuidv4(), type: 'collection', data: { selection: { pick: 'pages', type: 'list', below: b.id } } }] }
  });

  const paths = {
    one: pathOf(a, one),
    two: pathOf(a, two),
    footer: pathOf(a, footer),
    three: pathOf(b, three),
    events: pathOf(b, events),
    referencing: pathOf(b, referencing),
    dated: pathOf(b, dated),
    byId: pathOf(b, pagesById),
    byType: pathOf(b, pagesByType),
    german: pathOf(german, germanChild),
    english: pathOf(english, englishChild)
  };

  beforeAll(async () => {
    if ((await backend('get', `/pages/${rootPage.id}`)).status === 404) {
      expect((await backend('post', '/pages').send(rootPage)).status).toBe(201);
    }
    for (const entry of items) {
      expect((await backend('post', '/items').send(entry)).status).toBe(201);
    }
    for (const entry of pages) {
      expect((await backend('post', '/pages').send(entry)).status).toBe(201);
    }
  });

  afterAll(async () => {
    await backend('delete', '/shared/labels?locale=en-US');
    for (const entry of [...pages].reverse()) {
      await backend('delete', `/pages/${entry.id}`);
    }
    for (const entry of items) {
      await backend('delete', `/items/${entry.id}`);
    }
  });

  describe('scenarios', () => {
    test('a republished page without navigation change keeps the other pages cached', async () => {
      await warm(paths.one, paths.two, paths.three);

      await replacePage({ ...one, data: { description: 'second' } });

      const after = await html(paths.one);
      expect(after.headers['x-cache']).toBe('MISS');
      expect(after.text).toContain('<p class="page-description">second</p>');
      expect(await cacheOf(paths.two)).toBe('HIT');
      expect(await cacheOf(paths.three)).toBe('HIT');
    });

    test('a new menu title reaches the pages of the section; other sections stay cached', async () => {
      await warm(paths.one, paths.three, paths.german);

      await replacePage({ ...two, navigation: { title: 'Two renamed' } });

      const after = await html(paths.one);
      expect(after.headers['x-cache']).toBe('MISS');
      expect(after.text).toMatch(/<nav class="section-menu">[\s\S]*>Two renamed</);
      expect(await cacheOf(paths.three)).toBe('HIT');
      expect(await cacheOf(paths.german)).toBe('HIT');
    });

    test('a new independent item reaches the pages selecting its type only', async () => {
      await warm(paths.events, paths.three, paths.one);

      const event = item({ type: eventType, data: { text: 'A new event', location: `deps-${a.slug}` } });
      expect((await backend('post', '/items').send(event)).status).toBe(201);

      const after = await html(paths.events);
      expect(after.headers['x-cache']).toBe('MISS');
      expect(after.text).toContain('A new event');
      expect(await cacheOf(paths.three)).toBe('HIT');
      expect(await cacheOf(paths.one)).toBe('HIT');
    });

    test('changed English labels reach the English pages; the German pages stay cached', async () => {
      await warm(paths.english, paths.german);

      expect((await backend('put', '/shared/labels?locale=en-US').send({ footerNote: 'English note' })).status).toBeLessThan(300);

      const after = await html(paths.english);
      expect(after.headers['x-cache']).toBe('MISS');
      expect(after.text).toContain('<span class="footer-note">English note</span>');
      expect(await cacheOf(paths.german)).toBe('HIT');
    });

    test('a change of the tree removes every page', async () => {
      await warm(paths.one, paths.three, paths.german);

      const added = page({ parent: b.id, slug: 'added', name: 'Added' });
      expect((await backend('post', '/pages').send(added)).status).toBe(201);

      expect(await cacheOf(paths.one)).toBe('MISS');
      expect(await cacheOf(paths.german)).toBe('MISS');
      expect((await html(paths.three)).text).toMatch(/<nav class="section-menu">[\s\S]*>Added</);
    });

    test('writes during rendering: a page never keeps what a write changed; an unaffected page is kept', async () => {
      for (let round = 0; round < 8; round += 1) {
        const description = `round ${round}`;
        await Promise.all([
          html(paths.one), html(paths.one), html(paths.three),
          replacePage({ ...one, data: { description } }),
          html(paths.one), html(paths.three)
        ]);
        expect((await html(paths.one)).text).toContain(`<p class="page-description">${description}</p>`);
      }
      await html(paths.three);
      expect(await cacheOf(paths.three)).toBe('HIT');
    });
  });

  describe('every template feature follows the writes it depends on', () => {
    test('an independent item shown by reference', async () => {
      await warm(paths.referencing);
      await replaceItem({ ...news, data: { author: 'Ada', email: 'ada@example.org', text: 'Updated news' } });
      expect((await html(paths.referencing)).text).toContain('Updated news');
    });

    test('protected e-mail addresses', async () => {
      expect((await html(paths.referencing)).text).toContain('ada(at)example.org');
      await warm(paths.referencing);
      await replaceItem({ ...news, data: { author: 'Ada', email: 'bob@example.org' } });
      const after = (await html(paths.referencing)).text;
      expect(after).toContain('bob(at)example.org');
      expect(after).not.toContain('ada(at)example.org');
    });

    test('dates of the items a selection picks', async () => {
      expect((await html(paths.dated)).text).toContain('<time datetime="2027-03-01">');
      await warm(paths.dated);
      await replaceItem({ ...text, data: { ...text.data, date: '2027-04-15' } });
      expect((await html(paths.dated)).text).toContain('<time datetime="2027-04-15">15 April 2027</time>');
    });

    test('a page selection by id, and one by type', async () => {
      const picked = async path => (await json(path)).body.slots.main[0].selected.selection.entries.map(entry => entry.data.description);
      expect(await picked(paths.byId)).toEqual(['listed']);
      expect(await picked(paths.byType)).toEqual(['listed']);
      await warm(paths.byId, paths.byType);
      expect((await json(paths.byId)).headers['x-cache']).toBe('HIT');

      await replacePage({ ...three, data: { description: 'relisted' } });

      expect(await picked(paths.byId)).toEqual(['relisted']);
      expect(await picked(paths.byType)).toEqual(['relisted']);
    });

    test('a selection that lists ids keeps its pages when another entry of the type changes', async () => {
      await warm(paths.byId, paths.byType, paths.dated);

      await replacePage({ ...otherList, data: { description: 'still not listed' } });
      await replaceItem({ ...otherText, data: { ...otherText.data, text: 'Still not listed' } });

      expect(await cacheOf(paths.byId)).toBe('HIT');
      expect(await cacheOf(paths.dated)).toBe('HIT');
      expect(await cacheOf(paths.byType)).toBe('MISS');
    });

    test('a page selection by type picks a page whose type changed to it', async () => {
      const picked = async path => (await json(path)).body.slots.main[0].selected.selection.entries.map(entry => entry.data.description).sort();
      expect(await picked(paths.byType)).not.toContain('joins');
      await warm(paths.byType);

      await replacePage({ ...four, type: 'list' });

      expect(await picked(paths.byType)).toContain('joins');
    });

    test('a page left out of a tree menu when hidden', async () => {
      await warm(paths.one);
      await replacePage({ ...two, navigation: { title: 'Two renamed', hidden: true } });
      expect((await html(paths.one)).text).not.toMatch(/<nav class="section-menu">[^]*?>Two renamed<[^]*?<\/nav>/);
      await replacePage({ ...two, navigation: { title: 'Two renamed' } });
      expect((await html(paths.one)).text).toMatch(/<nav class="section-menu">[\s\S]*>Two renamed</);
    });

    test('a list menu that names a page of another section', async () => {
      expect((await html(paths.footer)).text).toMatch(/<nav class="footer-menu">[\s\S]*>Three</);
      await warm(paths.footer, paths.one);

      await replacePage({ ...three, data: { description: 'relisted' }, navigation: { title: 'Three renamed' } });

      expect((await html(paths.footer)).text).toMatch(/<nav class="footer-menu">[\s\S]*>Three renamed</);
      expect(await cacheOf(paths.one)).toBe('HIT');
    });

    test('a breadcrumb that shows the section', async () => {
      await warm(paths.one);
      await replacePage({ ...a, navigation: { title: 'Section A renamed', section: true } });
      expect((await html(paths.one)).text).toMatch(/<nav class="breadcrumb">[^]*>Section A renamed</);
    });

    test('shared data without locale', async () => {
      await warm(paths.one, paths.german);
      expect((await backend('put', '/shared/labels').send({ footerNote: 'For all' })).status).toBeLessThan(300);
      expect((await html(paths.one)).text).toContain('<span class="footer-note">For all</span>');
      expect((await html(paths.german)).text).toContain('<span class="footer-note">For all</span>');
      expect((await backend('delete', '/shared/labels')).status).toBe(204);
    });
  });
});
