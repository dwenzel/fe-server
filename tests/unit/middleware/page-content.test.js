/**
 * Unit tests for the content of pages: type, data, locale, assets, slots and deletion
 */
import { v4 as uuidv4 } from 'uuid';
import { describe, test, beforeEach, jest, expect } from '@jest/globals';
import PagesMiddleware from '../../../src/middleware/pages.js';
import { LocalePolicy } from '../../../src/services/content/locales.js';
import { ContentStore } from '../../../src/services/content/content-store.js';
import { TypeRegistry } from '../../../src/services/types/type-registry.js';

const mockLogger = { info: jest.fn(), warn: jest.fn(), error: jest.fn() };

const mockResponse = () => {
  const res = {};
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  res.send = jest.fn().mockReturnValue(res);
  return res;
};

const registry = new TypeRegistry([
  { name: 'default', kind: 'page', slots: { main: {} } },
  {
    name: 'article',
    kind: 'page',
    schema: { type: 'object', required: ['teaser'], properties: { teaser: { type: 'string' } } },
    slots: { main: {} }
  },
  { name: 'text', kind: 'item', schema: { type: 'object', required: ['text'], properties: { text: { type: 'string' } } } }
]);

const text = (value) => ({ id: uuidv4(), type: 'text', data: { text: value } });

describe('Page content', () => {
  let store;
  let pages;
  let next;

  beforeEach(async () => {
    jest.clearAllMocks();
    store = new ContentStore(registry);
    pages = new PagesMiddleware(mockLogger, store);
    next = jest.fn();
  });

  /** Runs validation and, if it passes, creation; returns the response. */
  const write = async (page, method = 'POST') => {
    const req = { body: page, params: { id: page.id }, method };
    const res = mockResponse();
    let stored;
    await pages.validatePage(req, res, () => {
      next();
      stored = method === 'POST' ? pages.createPage(req, res) : pages.updatePage(req, res);
    });
    await stored;
    return res;
  };

  // The violations without the id of the page or item concerned; idsOf gives those
  const violationsOf = (res) => res.json.mock.calls[0][0].violations.map(violation => {
    const rest = { ...violation };
    delete rest.id;
    return rest;
  });
  const idsOf = (res) => res.json.mock.calls[0][0].violations.map(violation => violation.id);

  describe('type and data', () => {
    test('stores a page of a defined type with valid data', async () => {
      const page = { id: uuidv4(), type: 'article', data: { teaser: 'Short' } };

      expect((await write(page)).status).toHaveBeenCalledWith(201);
      expect(await pages.getPageWithSlots(page.id)).toEqual({ ...page, slots: {} });
    });

    test('rejects an undefined page type', async () => {
      const res = await write({ id: uuidv4(), type: 'gallery' });

      expect(res.status).toHaveBeenCalledWith(400);
      expect(violationsOf(res)).toEqual([{ location: '/type', message: 'undefined page type "gallery"' }]);
    });

    test('validates a page without type against the type default', async () => {
      const page = { id: uuidv4(), data: { anything: 1 } };

      expect((await write(page)).status).toHaveBeenCalledWith(201);
      expect((await pages.getPageWithSlots(page.id)).type).toBeUndefined();
    });

    test('lists data that violates the schema of the page type, with the id of the page', async () => {
      const page = { id: uuidv4(), type: 'article', data: { teaser: 3 } };
      const res = await write(page);

      expect(violationsOf(res)).toEqual([{ location: '/data/teaser', message: 'must be string' }]);
      expect(idsOf(res)).toEqual([page.id]);
    });

    test('lists missing required data', async () => {
      const res = await write({ id: uuidv4(), type: 'article' });

      expect(violationsOf(res)).toEqual([{ location: '/data/teaser', message: "must have required property 'teaser'" }]);
    });
  });

  describe('slots', () => {
    test('stores a page with three embedded items in its slot main', async () => {
      const items = [text('one'), text('two'), text('three')];
      const page = { id: uuidv4(), slots: { main: items } };

      expect((await write(page)).status).toHaveBeenCalledWith(201);
      expect((await pages.getPageWithSlots(page.id)).slots).toEqual({ main: items.map(item => ({ id: item.id })) });
      expect((await Promise.all(items.map(item => store.hasItem(item.id)))).every(Boolean)).toBe(true);
    });

    test('stores neither the page nor any item when an embedded item is invalid', async () => {
      const valid = text('valid');
      const invalid = { id: uuidv4(), type: 'text', data: { text: 1 } };
      const page = { id: uuidv4(), slots: { main: [valid, invalid] } };

      const res = await write(page);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(violationsOf(res)).toEqual([{ location: '/slots/main/1/data/text', message: 'must be string' }]);
      expect(idsOf(res)).toEqual([invalid.id]);
      expect(await pages.hasPage(page.id)).toBe(false);
      expect(await store.hasItem(valid.id)).toBe(false);
    });
  });

  describe('locale', () => {
    test('stores the locale in its canonical spelling', async () => {
      const page = { id: uuidv4(), locale: 'de-de' };

      expect((await write(page)).status).toHaveBeenCalledWith(201);
      expect((await pages.getPageWithSlots(page.id)).locale).toBe('de-DE');
    });

    test.each(['', 'english', 'en-', 'en_US', 42])('rejects %p', async (locale) => {
      const res = await write({ id: uuidv4(), locale });

      expect(res.status).toHaveBeenCalledWith(400);
      expect(violationsOf(res)).toEqual([{
        location: '/locale',
        message: 'locale must be a language with an optional script and region, such as de, de-DE or zh-Hant-TW'
      }]);
    });

    test('rejects a locale the site does not list', async () => {
      pages = new PagesMiddleware(mockLogger, store, LocalePolicy.fromList('de-DE,en-US'));

      const res = await write({ id: uuidv4(), locale: 'fr-FR' });

      expect(violationsOf(res)).toEqual([{ location: '/locale', message: 'locale "fr-FR" is not one of the locales of this site: de-DE, en-US' }]);
    });

    test('a page without locale inherits the locale of its nearest ancestor that has one', async () => {
      const root = { id: uuidv4(), isRoot: true, slug: '' };
      const en = { id: uuidv4(), parent: root.id, slug: 'en', locale: 'en-US' };
      const about = { id: uuidv4(), parent: en.id, slug: 'about' };
      const team = { id: uuidv4(), parent: about.id, slug: 'team' };
      for (const page of [root, en, about, team]) {
        await write(page);
      }

      expect(await pages.effectiveLocale(team.id)).toBe('en-US');
      expect(await pages.effectiveLocale(root.id)).toBeUndefined();
      expect((await pages.getDeliveredPage(team.id)).locale).toBe('en-US');
      expect((await pages.getPageWithSlots(team.id)).locale).toBeUndefined();
    });
  });

  describe('assets', () => {
    test('stores a page whose assets name one script', async () => {
      const page = { id: uuidv4(), assets: [{ kind: 'script', src: '/bundles/app.js' }] };

      expect((await write(page)).status).toHaveBeenCalledWith(201);
      expect((await pages.getPageWithSlots(page.id)).assets).toEqual(page.assets);
    });

    test('rejects an asset that is neither a style nor a script, and one without src', async () => {
      const res = await write({ id: uuidv4(), assets: [{ kind: 'font', src: '/f.woff2' }, { kind: 'style' }, 'x'] });

      expect(violationsOf(res)).toEqual([
        { location: '/assets/0/kind', message: 'kind must be one of: style, script' },
        { location: '/assets/1/src', message: 'src must name where the asset is loaded from' },
        { location: '/assets/2', message: 'an asset must be an object with kind and src' }
      ]);
    });

    test('rejects assets that are not a list', async () => {
      const res = await write({ id: uuidv4(), assets: { kind: 'script' } });

      expect(violationsOf(res)).toEqual([{ location: '/assets', message: 'assets must be a list' }]);
    });
  });

  describe('navigation', () => {
    test('stores and delivers the navigation object of a page', async () => {
      const page = { id: uuidv4(), navigation: { title: 'Menu title', hidden: false, position: 3, section: true } };

      expect((await write(page)).status).toHaveBeenCalledWith(201);
      expect((await pages.getPageWithSlots(page.id)).navigation).toEqual(page.navigation);
    });

    test('rejects wrong values and unknown properties, naming each', async () => {
      const res = await write({ id: uuidv4(), navigation: { title: '', hidden: 'no', position: 1.5, section: 1, order: 2 } });

      expect(violationsOf(res)).toEqual([
        { location: '/navigation/title', message: 'title must be a non-empty string' },
        { location: '/navigation/hidden', message: 'hidden must be true or false' },
        { location: '/navigation/position', message: 'position must be an integer' },
        { location: '/navigation/section', message: 'section must be true or false' },
        { location: '/navigation/order', message: 'unknown property order; allowed: title, hidden, position, section, menus' }
      ]);
    });

    test('stores menu lists of page references and links, also to pages not stored yet', async () => {
      const menus = {
        footer: [
          { page: uuidv4() },
          { page: uuidv4(), title: 'Press', values: { isSignLanguage: true } },
          { url: 'https://example.org/press', title: 'Press room' }
        ],
        meta: []
      };
      const page = { id: uuidv4(), navigation: { section: true, menus } };

      expect((await write(page)).status).toHaveBeenCalledWith(201);
      expect((await pages.getPageWithSlots(page.id)).navigation.menus).toEqual(menus);
    });

    test('rejects invalid menu lists and names the location of each violation', async () => {
      const res = await write({
        id: uuidv4(),
        navigation: {
          menus: {
            '': [],
            meta: 'x',
            footer: [
              'x',
              {},
              { page: 'not-an-id' },
              { url: 'https://example.org' },
              { page: uuidv4(), url: 'https://example.org', title: 'Both' },
              { page: uuidv4(), title: '', target: '_blank' },
              { url: '', title: 'Empty', values: [] },
              { page: uuidv4(), values: { current: true, icon: 'x' } }
            ]
          }
        }
      });

      expect(violationsOf(res)).toEqual([
        { location: '/navigation/menus/', message: 'a list name must not be empty' },
        { location: '/navigation/menus/meta', message: 'a menu list must be a list of entries' },
        { location: '/navigation/menus/footer/0', message: 'an entry must be an object with page, or with url and title' },
        { location: '/navigation/menus/footer/1', message: 'an entry needs page, or url and title' },
        { location: '/navigation/menus/footer/2/page', message: 'page must be the id of a page' },
        { location: '/navigation/menus/footer/3/title', message: 'an entry with url needs a title' },
        { location: '/navigation/menus/footer/4', message: 'an entry has either page or url, not both' },
        { location: '/navigation/menus/footer/5/target', message: 'unknown property target; allowed: page, url, title, values' },
        { location: '/navigation/menus/footer/5/title', message: 'title must be a non-empty string' },
        { location: '/navigation/menus/footer/6/url', message: 'url must be a non-empty string' },
        { location: '/navigation/menus/footer/6/values', message: 'values must be an object' },
        { location: '/navigation/menus/footer/7/values/current', message: 'current is a field the server sets; values must not use: title, path, active, current, external' }
      ]);
    });

    test('rejects menus that are not an object', async () => {
      const res = await write({ id: uuidv4(), navigation: { menus: ['footer'] } });

      expect(violationsOf(res)).toEqual([{ location: '/navigation/menus', message: 'menus must be an object of list names and lists' }]);
    });

    test.each([[[]], ['menu'], [null]])('rejects navigation %j that is not an object', async (navigation) => {
      const res = await write({ id: uuidv4(), navigation });

      expect(violationsOf(res)).toEqual([{ location: '/navigation', message: 'navigation must be an object' }]);
    });
  });

  describe('parent', () => {
    test('rejects a page whose parent is not stored, and names the parent', async () => {
      const parent = uuidv4();
      const page = { id: uuidv4(), parent, slug: 'orphan' };

      const res = await write(page);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json.mock.calls[0][0].violations).toEqual([{ id: page.id, location: '/parent', message: `parent page ${parent} is not stored` }]);
      expect(await pages.hasPage(page.id)).toBe(false);
    });

    test('rejects a page that would become its own parent or ancestor', async () => {
      const root = { id: uuidv4(), isRoot: true, slug: '' };
      const section = { id: uuidv4(), parent: root.id, slug: 'section' };
      const leaf = { id: uuidv4(), parent: section.id, slug: 'leaf' };
      for (const page of [root, section, leaf]) {
        expect((await write(page)).status).toHaveBeenCalledWith(201);
      }

      expect(violationsOf(await write({ ...section, parent: section.id }, 'PUT'))).toEqual([{ location: '/parent', message: 'a page cannot be its own parent' }]);
      expect(violationsOf(await write({ ...section, parent: leaf.id }, 'PUT'))).toEqual([{ location: '/parent', message: `parent page ${leaf.id} lies below page ${section.id}` }]);
      expect((await pages.getPageWithSlots(section.id)).parent).toBe(root.id);
    });
  });

  test('reports violations of several properties together', async () => {
    const res = await write({ id: uuidv4(), type: 'article', locale: 'x', assets: [{ kind: 'font', src: 'a' }] });

    expect(violationsOf(res).map(v => v.location)).toEqual(['/locale', '/assets/0/kind', '/data/teaser']);
  });

  describe('deletion', () => {
    const remove = async (id) => {
      const res = mockResponse();
      await pages.deletePage({ params: { id } }, res);
      return res;
    };

    test('removes the embedded items and keeps the referenced independent items', async () => {
      const independent = text('independent');
      await store.applyIndependentItem((await store.prepareIndependentItem(independent)).plan);
      const embedded = text('embedded');
      const page = { id: uuidv4(), slots: { main: [embedded, { ref: independent.id }] } };
      await write(page);

      expect((await remove(page.id)).status).toHaveBeenCalledWith(204);
      expect(await store.hasItem(embedded.id)).toBe(false);
      expect(await store.hasItem(independent.id)).toBe(true);
    });

    test('refuses to delete the root page or any other page while it has child pages', async () => {
      const root = { id: uuidv4(), isRoot: true, slug: '' };
      const section = { id: uuidv4(), parent: root.id, slug: 'section' };
      const leaf = { id: uuidv4(), parent: section.id, slug: 'leaf' };
      for (const page of [root, section, leaf]) {
        await write(page);
      }

      expect((await remove(root.id)).status).toHaveBeenCalledWith(400);
      expect((await remove(section.id)).status).toHaveBeenCalledWith(400);
      expect((await remove(leaf.id)).status).toHaveBeenCalledWith(204);
      expect((await remove(section.id)).status).toHaveBeenCalledWith(204);
    });

    test('answers 404 for an unknown page', async () => {
      expect((await remove(uuidv4())).status).toHaveBeenCalledWith(404);
    });
  });

  describe('redirect pages', () => {
    test('are stored without type, data and slots, also when the default type requires data', async () => {
      const strict = new ContentStore(new TypeRegistry([{ name: 'default', kind: 'page', schema: { type: 'object', required: ['title'] }, slots: { main: {} } }]));
      pages = new PagesMiddleware(mockLogger, strict);
      const page = { id: uuidv4(), name: 'Careers', redirect: { firstChild: true } };

      expect((await write(page)).status).toHaveBeenCalledWith(201);
      expect(await pages.getPageWithSlots(page.id)).toEqual({ ...page, slots: {} });
    });

    test('a page that becomes a redirect page loses its items', async () => {
      const id = uuidv4();
      expect((await write({ id, type: 'default', slots: { main: [text('before')] } })).status).toHaveBeenCalledWith(201);

      expect((await write({ id, name: 'Careers', redirect: { page: uuidv4() } }, 'PUT')).status).toHaveBeenCalledWith(200);
      expect((await pages.getPageWithSlots(id)).slots).toEqual({});
    });
  });
});
