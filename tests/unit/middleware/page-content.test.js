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

  beforeEach(() => {
    jest.clearAllMocks();
    store = new ContentStore(registry);
    pages = new PagesMiddleware(mockLogger, store);
    next = jest.fn();
  });

  /** Runs validation and, if it passes, creation; returns the response. */
  const write = (page, method = 'POST') => {
    const req = { body: page, params: { id: page.id }, method };
    const res = mockResponse();
    pages.validatePage(req, res, () => {
      next();
      if (method === 'POST') {
        pages.createPage(req, res);
      } else {
        pages.updatePage(req, res);
      }
    });
    return res;
  };

  const violationsOf = (res) => res.json.mock.calls[0][0].violations;

  describe('type and data', () => {
    test('stores a page of a defined type with valid data', () => {
      const page = { id: uuidv4(), type: 'article', data: { teaser: 'Short' } };

      expect(write(page).status).toHaveBeenCalledWith(201);
      expect(pages.getPageWithSlots(page.id)).toEqual({ ...page, slots: {} });
    });

    test('rejects an undefined page type', () => {
      const res = write({ id: uuidv4(), type: 'gallery' });

      expect(res.status).toHaveBeenCalledWith(400);
      expect(violationsOf(res)).toEqual([{ location: '/type', message: 'undefined page type "gallery"' }]);
    });

    test('validates a page without type against the type default', () => {
      const page = { id: uuidv4(), data: { anything: 1 } };

      expect(write(page).status).toHaveBeenCalledWith(201);
      expect(pages.getPageWithSlots(page.id).type).toBeUndefined();
    });

    test('lists data that violates the schema of the page type', () => {
      const res = write({ id: uuidv4(), type: 'article', data: { teaser: 3 } });

      expect(violationsOf(res)).toEqual([{ location: '/data/teaser', message: 'must be string' }]);
    });

    test('lists missing required data', () => {
      const res = write({ id: uuidv4(), type: 'article' });

      expect(violationsOf(res)).toEqual([{ location: '/data/teaser', message: "must have required property 'teaser'" }]);
    });
  });

  describe('slots', () => {
    test('stores a page with three embedded items in its slot main', () => {
      const items = [text('one'), text('two'), text('three')];
      const page = { id: uuidv4(), slots: { main: items } };

      expect(write(page).status).toHaveBeenCalledWith(201);
      expect(pages.getPageWithSlots(page.id).slots).toEqual({ main: items.map(item => ({ id: item.id })) });
      expect(items.every(item => store.hasItem(item.id))).toBe(true);
    });

    test('stores neither the page nor any item when an embedded item is invalid', () => {
      const valid = text('valid');
      const invalid = { id: uuidv4(), type: 'text', data: { text: 1 } };
      const page = { id: uuidv4(), slots: { main: [valid, invalid] } };

      const res = write(page);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(violationsOf(res)).toEqual([{ location: '/slots/main/1/data/text', message: 'must be string' }]);
      expect(pages.hasPage(page.id)).toBe(false);
      expect(store.hasItem(valid.id)).toBe(false);
    });
  });

  describe('locale', () => {
    test('stores the locale in its canonical spelling', () => {
      const page = { id: uuidv4(), locale: 'de-de' };

      expect(write(page).status).toHaveBeenCalledWith(201);
      expect(pages.getPageWithSlots(page.id).locale).toBe('de-DE');
    });

    test.each(['', 'english', 'en-', 'en_US', 42])('rejects %p', (locale) => {
      const res = write({ id: uuidv4(), locale });

      expect(res.status).toHaveBeenCalledWith(400);
      expect(violationsOf(res)).toEqual([{
        location: '/locale',
        message: 'locale must be a language with an optional script and region, such as de, de-DE or zh-Hant-TW'
      }]);
    });

    test('rejects a locale the site does not list', () => {
      pages = new PagesMiddleware(mockLogger, store, LocalePolicy.fromList('de-DE,en-US'));

      const res = write({ id: uuidv4(), locale: 'fr-FR' });

      expect(violationsOf(res)).toEqual([{ location: '/locale', message: 'locale "fr-FR" is not one of the locales of this site: de-DE, en-US' }]);
    });

    test('a page without locale inherits the locale of its nearest ancestor that has one', () => {
      const root = { id: uuidv4(), isRoot: true, slug: '' };
      const en = { id: uuidv4(), parent: root.id, slug: 'en', locale: 'en-US' };
      const about = { id: uuidv4(), parent: en.id, slug: 'about' };
      const team = { id: uuidv4(), parent: about.id, slug: 'team' };
      [root, en, about, team].forEach(page => write(page));

      expect(pages.effectiveLocale(team.id)).toBe('en-US');
      expect(pages.effectiveLocale(root.id)).toBeUndefined();
      expect(pages.getDeliveredPage(team.id).locale).toBe('en-US');
      expect(pages.getPageWithSlots(team.id).locale).toBeUndefined();
    });
  });

  describe('assets', () => {
    test('stores a page whose assets name one script', () => {
      const page = { id: uuidv4(), assets: [{ kind: 'script', src: '/bundles/app.js' }] };

      expect(write(page).status).toHaveBeenCalledWith(201);
      expect(pages.getPageWithSlots(page.id).assets).toEqual(page.assets);
    });

    test('rejects an asset that is neither a style nor a script, and one without src', () => {
      const res = write({ id: uuidv4(), assets: [{ kind: 'font', src: '/f.woff2' }, { kind: 'style' }, 'x'] });

      expect(violationsOf(res)).toEqual([
        { location: '/assets/0/kind', message: 'kind must be one of: style, script' },
        { location: '/assets/1/src', message: 'src must name where the asset is loaded from' },
        { location: '/assets/2', message: 'an asset must be an object with kind and src' }
      ]);
    });

    test('rejects assets that are not a list', () => {
      const res = write({ id: uuidv4(), assets: { kind: 'script' } });

      expect(violationsOf(res)).toEqual([{ location: '/assets', message: 'assets must be a list' }]);
    });
  });

  test('reports violations of several properties together', () => {
    const res = write({ id: uuidv4(), type: 'article', locale: 'x', assets: [{ kind: 'font', src: 'a' }] });

    expect(violationsOf(res).map(v => v.location)).toEqual(['/locale', '/assets/0/kind', '/data/teaser']);
  });

  describe('deletion', () => {
    const remove = (id) => {
      const res = mockResponse();
      pages.deletePage({ params: { id } }, res);
      return res;
    };

    test('removes the embedded items and keeps the referenced independent items', () => {
      const independent = text('independent');
      store.applyIndependentItem(store.prepareIndependentItem(independent).plan);
      const embedded = text('embedded');
      const page = { id: uuidv4(), slots: { main: [embedded, { ref: independent.id }] } };
      write(page);

      expect(remove(page.id).status).toHaveBeenCalledWith(204);
      expect(store.hasItem(embedded.id)).toBe(false);
      expect(store.hasItem(independent.id)).toBe(true);
    });

    test('refuses to delete the root page or any other page while it has child pages', () => {
      const root = { id: uuidv4(), isRoot: true, slug: '' };
      const section = { id: uuidv4(), parent: root.id, slug: 'section' };
      const leaf = { id: uuidv4(), parent: section.id, slug: 'leaf' };
      [root, section, leaf].forEach(page => write(page));

      expect(remove(root.id).status).toHaveBeenCalledWith(400);
      expect(remove(section.id).status).toHaveBeenCalledWith(400);
      expect(remove(leaf.id).status).toHaveBeenCalledWith(204);
      expect(remove(section.id).status).toHaveBeenCalledWith(204);
    });

    test('answers 404 for an unknown page', () => {
      expect(remove(uuidv4()).status).toHaveBeenCalledWith(404);
    });
  });
});
