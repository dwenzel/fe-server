import fs from 'fs';
import path from 'path';
import request from 'supertest';
import * as YAML from 'js-yaml';
import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import { v4 as uuidv4 } from 'uuid';
import { describe, test, expect, afterAll } from '@jest/globals';

const API_URL = process.env.API_URL || 'http://localhost:8080';
const API_KEY = process.env.API_KEY || 'test-api-key';

const backend = {
  post: (path, body) => request(API_URL).post(`/api/v1/backend${path}`).set('X-Api-Key', API_KEY).send(body),
  put: (path, body) => request(API_URL).put(`/api/v1/backend${path}`).set('X-Api-Key', API_KEY).send(body),
  delete: (path) => request(API_URL).delete(`/api/v1/backend${path}`).set('X-Api-Key', API_KEY),
  get: (path) => request(API_URL).get(`/api/v1/backend${path}`).set('X-Api-Key', API_KEY)
};
const deliver = (path, accept = 'application/json') => request(API_URL).get(`/api/v1${path}`).set('Accept', accept);

/** Validators for the documented responses, compiled from spec/feServerAPI.yaml */
function responseValidators() {
  const spec = YAML.load(fs.readFileSync(path.join(process.cwd(), 'spec/feServerAPI.yaml'), 'utf8'));
  const ajv = new Ajv({ strict: false, allErrors: true });
  addFormats(ajv);
  ajv.addSchema({ components: spec.components }, 'openapi');
  return {
    page: ajv.compile({ $ref: 'openapi#/components/schemas/DeliveredPage' }),
    item: ajv.compile({ $ref: 'openapi#/components/schemas/DeliveredItem' })
  };
}
const validate = responseValidators();
const expectDocumented = (validator, body) => {
  expect(validator(body) ? [] : validator.errors).toEqual([]);
};

const text = (value) => ({ id: uuidv4(), type: 'dynamic', data: { text: value } });

describe('Delivery of the item tree', () => {
  const pages = [];
  const items = [];

  const createPage = async (page) => {
    const response = await backend.post('/pages', page);
    expect(response.status).toBe(201);
    pages.unshift(page.id);
    return page;
  };
  const createItem = async (item) => {
    const response = await backend.post('/items', item);
    expect(response.status).toBe(201);
    items.push(item.id);
    return item;
  };

  afterAll(async () => {
    for (const id of pages) {
      await backend.delete(`/pages/${id}`);
    }
    for (const id of items) {
      await backend.delete(`/items/${id}`);
    }
  });

  test('a page without items is delivered with no slot entries', async () => {
    const page = await createPage({ id: uuidv4(), slug: `empty-${uuidv4()}` });

    const response = await deliver(`/pages/${page.id}`);

    expect(response.status).toBe(200);
    expect(response.body.slots).toEqual({});
  });

  test('nested items are delivered by slot and in order', async () => {
    const first = text('first');
    const second = text('second');
    const list = { id: uuidv4(), type: 'list', data: { layout: 'grid' }, slots: { entries: [first, second] } };
    const page = await createPage({ id: uuidv4(), slug: `nested-${uuidv4()}`, slots: { main: [list] } });

    const response = await deliver(`/pages/${page.id}`);

    expect(response.status).toBe(200);
    expectDocumented(validate.page, response.body);
    expect(response.body.slots.main).toEqual([{
      id: list.id,
      type: 'list',
      data: { layout: 'grid' },
      slots: { entries: [{ ...first, slots: {} }, { ...second, slots: {} }] }
    }]);
  });

  test('a reference is delivered as the current content of the item', async () => {
    const shared = await createItem(text('before'));
    const page = await createPage({ id: uuidv4(), slug: `ref-${uuidv4()}`, slots: { main: [{ ref: shared.id }] } });
    expect((await backend.put(`/items/${shared.id}`, { ...shared, data: { text: 'after' } })).status).toBe(200);

    const response = await deliver(`/pages/${page.id}`);

    expect(response.body.slots.main).toEqual([{ ...shared, data: { text: 'after' }, slots: {} }]);
    // The backend still reads the page as stored, with the reference
    expect((await backend.get(`/pages/${page.id}`)).body.slots.main).toEqual([{ ref: shared.id }]);
  });

  test('a selection is delivered as the items it picks, resolved each time', async () => {
    const category = `delivery-${uuidv4()}`;
    const older = await createItem({ id: uuidv4(), type: 'news', data: { date: '2026-01-01', category } });
    const selection = {
      pick: 'items',
      type: 'news',
      filter: [{ property: 'category', equals: category }],
      order: [{ property: 'date', direction: 'desc' }],
      limit: 1
    };
    const collection = { id: uuidv4(), type: 'collection', data: { headline: 'Latest', selection } };
    const page = await createPage({ id: uuidv4(), slug: `list-${uuidv4()}`, slots: { main: [collection] } });

    const before = (await deliver(`/pages/${page.id}`)).body.slots.main[0];
    expect(before.data).toEqual({ headline: 'Latest', selection });
    expect(before.selected.selection).toEqual({ total: 1, entries: [{ ...older, slots: {} }] });

    const newer = await createItem({ id: uuidv4(), type: 'news-press', data: { date: '2026-02-01', category } });
    const delivered = (await deliver(`/pages/${page.id}`)).body;
    expectDocumented(validate.page, delivered);
    const after = delivered.slots.main[0];
    expect(after.selected.selection.total).toBe(2);
    expect(after.selected.selection.entries.map(item => item.id)).toEqual([newer.id]);
  });

  describe('selections of pages delivered in a page', () => {
    const select = (section) => ({ pick: 'pages', type: 'list', below: section.id, order: [{ property: 'description', direction: 'desc' }], limit: 3 });

    test('the page containing the selection is not picked, and the total does not count it', async () => {
      const section = await createPage({ id: uuidv4(), slug: `holder-${uuidv4()}` });
      const article = (slug, date, slots) => createPage({ id: uuidv4(), parent: section.id, slug, type: 'list', data: { description: date }, ...(slots ? { slots } : {}) });
      const older = await article('older', '2026-01-01');
      const old = await article('old', '2026-02-01');
      const recent = await article('recent', '2026-03-01');
      const holder = await article('holder', '2026-04-01', { main: [{ id: uuidv4(), type: 'collection', data: { selection: select(section) } }] });

      const delivered = (await deliver(`/pages/${holder.id}`)).body;
      expectDocumented(validate.page, delivered);
      const selected = delivered.slots.main[0].selected.selection;
      expect(selected.total).toBe(3);
      expect(selected.entries.map(page => page.id)).toEqual([recent.id, old.id, older.id]);
    });

    test('only pages of the same effective locale are picked; an item on its own picks without restriction', async () => {
      const section = await createPage({ id: uuidv4(), slug: `languages-${uuidv4()}` });
      const de = await createPage({ id: uuidv4(), parent: section.id, slug: 'de', locale: 'de-DE' });
      const en = await createPage({ id: uuidv4(), parent: section.id, slug: 'en', locale: 'en-US' });
      const article = (parent, slug, date) => createPage({ id: uuidv4(), parent: parent.id, slug, type: 'list', data: { description: date } });
      const german = await article(de, 'artikel', '2026-01-01');
      const english = await article(en, 'article', '2026-02-01');
      const list = await createItem({ id: uuidv4(), type: 'collection', data: { selection: select(section) } });
      const holder = await createPage({ id: uuidv4(), parent: de.id, slug: 'start', slots: { main: [{ ref: list.id }] } });

      const inPage = (await deliver(`/pages/${holder.id}`)).body.slots.main[0].selected.selection;
      expect(inPage.entries.map(page => page.id)).toEqual([german.id]);

      const alone = (await deliver(`/items/${list.id}`)).body.selected.selection;
      expect(alone.entries.map(page => page.id)).toEqual([english.id, german.id]);
    });

    test('listed pages are picked in the listed order, without the page itself and regardless of locale', async () => {
      const section = await createPage({ id: uuidv4(), slug: `picked-${uuidv4()}` });
      const de = await createPage({ id: uuidv4(), parent: section.id, slug: 'de', locale: 'de-DE' });
      const en = await createPage({ id: uuidv4(), parent: section.id, slug: 'en', locale: 'en-US' });
      const article = (parent, slug, date) => createPage({ id: uuidv4(), parent: parent.id, slug, type: 'list', data: { description: date } });
      const first = await article(en, 'first', '2026-01-01');
      const fallback = await article(de, 'fallback', '2026-02-01');
      const holderId = uuidv4();
      const picked = { pick: 'pages', ids: [fallback.id, holderId, uuidv4(), first.id] };
      const holder = await createPage({ id: holderId, parent: en.id, slug: 'start', slots: { main: [{ id: uuidv4(), type: 'collection', data: { selection: picked } }] } });

      const delivered = (await deliver(`/pages/${holder.id}`)).body;
      expectDocumented(validate.page, delivered);
      const selected = delivered.slots.main[0].selected.selection;
      expect(selected.total).toBe(2);
      expect(selected.entries.map(page => page.path)).toEqual([`/${section.slug}/de/fallback`, `/${section.slug}/en/first`]);
    });

    test('a bound relative to today picks the entries of today and later, as of the day of delivery', async () => {
      // The day as the server sees it: in its time zone (TIME_ZONE, default UTC), which the test shares
      const day = (offset) => {
        const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: process.env.TIME_ZONE || 'UTC', year: 'numeric', month: 'numeric', day: 'numeric' })
          .formatToParts(new Date()).map(part => [part.type, part.value]));
        return new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day) + offset)).toISOString().slice(0, 10);
      };
      const section = await createPage({ id: uuidv4(), slug: `upcoming-${uuidv4()}` });
      const event = (slug, start) => createPage({ id: uuidv4(), parent: section.id, slug, type: 'list', data: { description: start } });
      await event('yesterday', `${day(-1)}T18:00:00`);
      const today = await event('today', `${day(0)}T18:00:00`);
      const tomorrow = await event('tomorrow', day(1));
      const upcoming = { pick: 'pages', type: 'list', below: section.id, filter: [{ property: 'description', from: { today: 0 } }], order: [{ property: 'description' }] };
      const holder = await createPage({ id: uuidv4(), parent: section.id, slug: 'start', slots: { main: [{ id: uuidv4(), type: 'collection', data: { selection: upcoming } }] } });

      const delivered = (await deliver(`/pages/${holder.id}`)).body;
      expectDocumented(validate.page, delivered);
      const selected = delivered.slots.main[0].selected.selection;
      expect(selected.entries.map(page => page.id)).toEqual([today.id, tomorrow.id]);
      expect(delivered.slots.main[0].data.selection.filter[0].from).toEqual({ today: 0 });
    });

    test('a relative date outside a range bound is refused', async () => {
      for (const filter of [{ property: 'description', equals: { today: 0 } }, { property: 'description', from: { today: 1.5 } }]) {
        const response = await backend.post('/items', { id: uuidv4(), type: 'collection', data: { selection: { pick: 'pages', type: 'list', filter: [filter] } } });
        expect({ filter, status: response.status }).toEqual({ filter, status: 400 });
      }
    });

    test('a selection without type or with an id that is not a UUID is refused', async () => {
      for (const selection of [{ pick: 'pages' }, { pick: 'pages', ids: ['page-1'] }]) {
        const response = await backend.post('/items', { id: uuidv4(), type: 'collection', data: { selection } });
        expect({ selection, status: response.status }).toEqual({ selection, status: 400 });
      }
    });
  });

  test('an item of delivery mode data is delivered as JSON by id, also when HTML is asked for', async () => {
    const widget = await createItem({ id: uuidv4(), type: 'widget', data: { component: 'map', settings: { zoom: 12 } } });

    for (const accept of ['application/json', 'text/html']) {
      const response = await deliver(`/items/${widget.id}`, accept);
      expect(response.status).toBe(200);
      expect(response.type).toBe('application/json');
      expectDocumented(validate.item, response.body);
      expect(response.body).toEqual({ ...widget, slots: {} });
    }
  });
});
