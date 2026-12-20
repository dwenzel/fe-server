/**
 * Functional tests for publications: a page with its embedded items, or an independent item,
 * accepted or rejected as a whole.
 */
import request from 'supertest';
import { v4 as uuidv4 } from 'uuid';
import { describe, test, expect, beforeAll } from '@jest/globals';

const API_URL = process.env.API_URL || 'http://localhost:8080';
const API_KEY = process.env.API_KEY || 'test-api-key';

const backend = {
  post: (path, body) => request(API_URL).post(`/api/v1/backend${path}`).set('X-Api-Key', API_KEY).send(body),
  put: (path, body) => request(API_URL).put(`/api/v1/backend${path}`).set('X-Api-Key', API_KEY).send(body),
  delete: (path) => request(API_URL).delete(`/api/v1/backend${path}`).set('X-Api-Key', API_KEY),
  get: (path) => request(API_URL).get(`/api/v1/backend${path}`).set('X-Api-Key', API_KEY)
};

const text = (value) => ({ id: uuidv4(), type: 'dynamic', data: { text: value } });
const statusOf = async (id) => (await backend.get(`/items/${id}`)).status;

describe('Publications', () => {
  let rootId;

  beforeAll(async () => {
    const root = (await backend.get('/pages')).body.find(page => page.isRoot === true);
    rootId = root ? root.id : uuidv4();
    if (!root) {
      expect((await backend.post('/pages', { id: rootId, isRoot: true, slug: '' })).status).toBe(201);
    }
  });

  describe('of a page with its items', () => {
    const pageId = uuidv4();
    const [one, two, three, four, five] = ['one', 'two', 'three', 'four', 'five'].map(text);
    const list = { id: three.id, type: 'list', data: {}, slots: { entries: [four, five] } };
    const page = () => ({ id: pageId, parent: rootId, slug: 'publication', name: 'Publication', slots: { main: [one, two, list] } });

    test('first publication stores the page and all five items', async () => {
      const response = await backend.post('/pages', page());

      expect(response.status).toBe(201);
      expect((await backend.get(`/pages/${pageId}`)).body.slots).toEqual({ main: [{ id: one.id }, { id: two.id }, { id: three.id }] });
      expect(await Promise.all([one, two, three, four, five].map(item => statusOf(item.id)))).toEqual([200, 200, 200, 200, 200]);
      expect((await backend.get(`/items/${three.id}`)).body.slots).toEqual({ entries: [{ id: four.id }, { id: five.id }] });
    });

    test('repeated publication leaves the stored state as it was', async () => {
      const before = (await backend.get(`/pages/${pageId}`)).body;
      const itemsBefore = await Promise.all([one, two, three, four, five].map(async item => (await backend.get(`/items/${item.id}`)).body));

      expect((await backend.post('/pages', page())).status).toBe(201);

      expect((await backend.get(`/pages/${pageId}`)).body).toEqual(before);
      expect(await Promise.all([one, two, three, four, five].map(async item => (await backend.get(`/items/${item.id}`)).body))).toEqual(itemsBefore);
    });

    test('republication with fewer items removes the items left out, with their own items', async () => {
      const response = await backend.put(`/pages/${pageId}`, { ...page(), slots: { main: [one, two] } });

      expect(response.status).toBe(200);
      expect(await Promise.all([one, two, three, four, five].map(item => statusOf(item.id)))).toEqual([200, 200, 404, 404, 404]);
    });

    test('a publication with one invalid item among ten is rejected as a whole, naming that item', async () => {
      const items = Array.from({ length: 10 }, (_, index) => text(`item ${index}`));
      items[6] = { ...items[6], data: { text: 42 } };
      const before = (await backend.get(`/pages/${pageId}`)).body;

      const response = await backend.put(`/pages/${pageId}`, { ...page(), name: 'Changed', slots: { main: items } });

      expect(response.status).toBe(400);
      expect(response.body.violations).toEqual([{ id: items[6].id, location: '/slots/main/6/data/text', message: 'must be string' }]);
      expect((await backend.get(`/pages/${pageId}`)).body).toEqual(before);
      expect(await statusOf(items[0].id)).toBe(404);
      expect(await Promise.all([one, two].map(item => statusOf(item.id)))).toEqual([200, 200]);
    });

    test('lists every violation with the id of the page or item concerned', async () => {
      const bad = { id: uuidv4(), type: 'list', data: { columns: 0 }, slots: { entries: [{ id: uuidv4(), type: 'dynamic', data: { text: 1 } }] } };

      const response = await backend.put(`/pages/${pageId}`, { ...page(), type: 'default', data: { description: 3 }, slots: { main: [bad] } });

      expect(response.status).toBe(400);
      expect(response.body.violations).toEqual([
        { id: pageId, location: '/data/description', message: 'must be string' },
        { id: bad.id, location: '/slots/main/0/data/columns', message: 'must be >= 1' },
        { id: bad.slots.entries[0].id, location: '/slots/main/0/slots/entries/0/data/text', message: 'must be string' }
      ]);
    });

    test('a visitor during a publication receives the state before or after it', async () => {
      const first = [text('a'), text('b'), text('c')];
      const second = [text('d'), text('e')];
      expect((await backend.put(`/pages/${pageId}`, { ...page(), slots: { main: first } })).status).toBe(200);
      const states = [first, second].map(items => JSON.stringify(items.map(item => ({ id: item.id }))));

      const reads = [];
      const publication = backend.put(`/pages/${pageId}`, { ...page(), slots: { main: second } });
      for (let index = 0; index < 10; index++) {
        reads.push(backend.get(`/pages/${pageId}`));
      }
      const [published, ...answers] = await Promise.all([publication, ...reads]);

      expect(published.status).toBe(200);
      for (const answer of answers) {
        expect(states).toContain(JSON.stringify(answer.body.slots.main));
      }
    });

    test('concurrent publications of one page leave the state of one of them', async () => {
      const versions = Array.from({ length: 5 }, (_, index) => [text(`v${index} a`), text(`v${index} b`)]);

      const responses = await Promise.all(versions.map(items => backend.put(`/pages/${pageId}`, { ...page(), slots: { main: items } })));

      expect(responses.map(response => response.status)).toEqual([200, 200, 200, 200, 200]);
      const main = (await backend.get(`/pages/${pageId}`)).body.slots.main;
      const winner = versions.find(items => items[0].id === main[0].id);
      expect(main).toEqual(winner.map(item => ({ id: item.id })));
      const others = versions.filter(items => items !== winner).flat();
      expect(await Promise.all(others.map(item => statusOf(item.id)))).toEqual(others.map(() => 404));
    });
  });

  describe('parent pages', () => {
    test('a page whose parent is not stored is rejected, naming the parent', async () => {
      const [id, parent] = [uuidv4(), uuidv4()];

      const response = await backend.post('/pages', { id, parent, slug: 'orphan' });

      expect(response.status).toBe(400);
      expect(response.body.violations).toEqual([{ id, location: '/parent', message: `parent page ${parent} is not stored` }]);
      expect((await backend.get(`/pages/${id}`)).status).toBe(404);
    });
  });

  describe('of an independent item', () => {
    test('is stored with its embedded items, and replaced as a whole on republication', async () => {
      const [first, second] = [text('first'), text('second')];
      const item = { id: uuidv4(), type: 'list', data: {}, slots: { entries: [first, second] } };

      expect((await backend.post('/items', item)).status).toBe(201);
      expect((await backend.post('/items', item)).status).toBe(201);
      expect((await backend.put(`/items/${item.id}`, { ...item, slots: { entries: [second] } })).status).toBe(200);

      expect(await Promise.all([item, first, second].map(entry => statusOf(entry.id)))).toEqual([200, 404, 200]);
    });

    test('an invalid embedded item rejects the whole item, naming the embedded item', async () => {
      const inner = { id: uuidv4(), type: 'dynamic', data: { text: 5 } };
      const item = { id: uuidv4(), type: 'list', data: {}, slots: { entries: [text('fine'), inner] } };

      const response = await backend.post('/items', item);

      expect(response.status).toBe(400);
      expect(response.body.violations).toEqual([{ id: inner.id, location: '/slots/entries/1/data/text', message: 'must be string' }]);
      expect(await statusOf(item.id)).toBe(404);
    });
  });

  describe('unpublishing', () => {
    test('removes a leaf page and its embedded items; its path answers with status 404', async () => {
      const id = uuidv4();
      const items = [text('x'), text('y')];
      expect((await backend.post('/pages', { id, parent: rootId, slug: 'unpublished', slots: { main: items } })).status).toBe(201);
      expect((await request(API_URL).get('/unpublished').set('Accept', 'application/json')).status).toBe(200);

      expect((await backend.delete(`/pages/${id}`)).status).toBe(204);

      expect((await backend.get(`/pages/${id}`)).status).toBe(404);
      expect(await Promise.all(items.map(item => statusOf(item.id)))).toEqual([404, 404]);
      expect((await request(API_URL).get('/unpublished').set('Accept', 'application/json')).status).toBe(404);
    });

    test('is refused while the page has child pages', async () => {
      const [parent, child] = [uuidv4(), uuidv4()];
      expect((await backend.post('/pages', { id: parent, parent: rootId, slug: 'branch' })).status).toBe(201);
      expect((await backend.post('/pages', { id: child, parent, slug: 'leaf' })).status).toBe(201);

      expect((await backend.delete(`/pages/${parent}`)).status).toBe(400);
      expect((await backend.delete(`/pages/${child}`)).status).toBe(204);
      expect((await backend.delete(`/pages/${parent}`)).status).toBe(204);
    });
  });
});
