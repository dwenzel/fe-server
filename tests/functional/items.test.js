import request from 'supertest';
import { v4 as uuidv4 } from 'uuid';
import { describe, test, expect, beforeAll, afterAll } from '@jest/globals';

// Replace with actual server URL when deployed
const API_URL = process.env.API_URL || 'http://localhost:8080';
const API_KEY = process.env.API_KEY || 'test-api-key';

const backend = {
  post: (path, body) => request(API_URL).post(`/api/v1/backend${path}`).set('X-Api-Key', API_KEY).send(body),
  put: (path, body) => request(API_URL).put(`/api/v1/backend${path}`).set('X-Api-Key', API_KEY).send(body),
  delete: (path) => request(API_URL).delete(`/api/v1/backend${path}`).set('X-Api-Key', API_KEY),
  get: (path) => request(API_URL).get(`/api/v1/backend${path}`).set('X-Api-Key', API_KEY)
};

const text = (value) => ({ id: uuidv4(), type: 'dynamic', data: { text: value } });

describe('Items API', () => {
  let itemId;

  const newItem = {
    id: uuidv4(),
    name: 'Test Item',
    type: 'dynamic',
    data: { position: '1', text: '<p>This is a test item content</p>' }
  };

  const updatedItem = {
    ...newItem,
    name: 'Updated Test Item',
    data: { position: '1', text: '<p>This is updated test item content</p>' }
  };

  test('POST /backend/items - Create an independent item', async () => {
    itemId = newItem.id;

    const response = await backend.post('/items', newItem);

    expect(response.status).toBe(201);
    const stored = await backend.get(`/items/${itemId}`);
    expect(stored.body).toEqual({ ...newItem, slots: {} });
  });

  test('POST /backend/items - Should return 400 without id and type', async () => {
    const response = await backend.post('/items', { name: 'Invalid Item' });

    expect(response.status).toBe(400);
    expect(response.body.violations.map(v => v.location)).toEqual(['/id', '/type']);
  });

  test('POST /backend/items - Should name an undefined type', async () => {
    const id = uuidv4();
    const response = await backend.post('/items', { id, type: 'invalid-type' });

    expect(response.status).toBe(400);
    expect(response.body.violations).toEqual([{ id, location: '/type', message: 'undefined item type "invalid-type"' }]);
  });

  test('POST /backend/items - Should list data that violates the schema', async () => {
    const id = uuidv4();
    const response = await backend.post('/items', { id, type: 'list', data: { columns: 0 } });

    expect(response.status).toBe(400);
    expect(response.body.violations).toEqual([{ id, location: '/data/columns', message: 'must be >= 1' }]);
  });

  test('POST /backend/items - Should reject the retired parent property', async () => {
    const response = await backend.post('/items', { ...text('x'), parent: uuidv4() });

    expect(response.status).toBe(400);
    expect(response.body.violations[0].location).toBe('/parent');
  });

  test('PUT /backend/items/{id} - Update an item', async () => {
    const response = await backend.put(`/items/${itemId}`, { ...updatedItem, id: itemId });

    expect(response.status).toBe(200);
    const stored = await backend.get(`/items/${itemId}`);
    expect(stored.body.data.text).toBe('<p>This is updated test item content</p>');
  });

  test('PUT /backend/items/{id} - Should return 404 for non-existent item', async () => {
    const nonExistentId = uuidv4();

    const response = await backend.put(`/items/${nonExistentId}`, { ...updatedItem, id: nonExistentId });

    expect(response.status).toBe(404);
  });

  test('PUT /backend/items/{id} - Should return 401 without API key', async () => {
    const response = await request(API_URL)
      .put(`/api/v1/backend/items/${itemId}`)
      .send(updatedItem);

    expect(response.status).toBe(401);
  });

  test('DELETE /backend/items/{id} - Delete an item', async () => {
    const response = await backend.delete(`/items/${itemId}`);

    expect(response.status).toBe(204);
  });

  test('DELETE /backend/items/{id} - Should return 404 for non-existent item', async () => {
    const response = await backend.delete(`/items/${itemId}`);

    expect(response.status).toBe(404);
  });
});

describe('Embedded items', () => {
  const pageId = uuidv4();
  const [first, second, third] = [text('first'), text('second'), text('third')];

  beforeAll(async () => {
    const response = await backend.post('/pages', { id: pageId, name: 'Page with slots', slots: { main: [first, second, third] } });
    expect(response.status).toBe(201);
  });

  afterAll(async () => {
    await backend.delete(`/pages/${pageId}`);
  });

  test('are stored with the page and readable by id', async () => {
    const page = await backend.get(`/pages/${pageId}`);
    const item = await request(API_URL).get(`/api/v1/items/${second.id}`).set('Accept', 'application/json');

    expect(page.body.slots).toEqual({ main: [{ id: first.id }, { id: second.id }, { id: third.id }] });
    expect(item.status).toBe(200);
    expect(item.body).toEqual({ ...second, slots: {} });
  });

  test('answer a direct write or removal with 409 and the holder', async () => {
    const write = await backend.put(`/items/${second.id}`, { ...second, data: { text: 'changed' } });
    const removal = await backend.delete(`/items/${second.id}`);

    expect(write.status).toBe(409);
    expect(write.body.holder).toEqual({ kind: 'page', id: pageId });
    expect(removal.status).toBe(409);
  });

  test('are reordered by writing the page with the new order', async () => {
    const response = await backend.put(`/pages/${pageId}`, { id: pageId, name: 'Page with slots', slots: { main: [third, first, second] } });

    expect(response.status).toBe(200);
    expect((await backend.get(`/pages/${pageId}`)).body.slots.main).toEqual([{ id: third.id }, { id: first.id }, { id: second.id }]);
  });

  test('are removed when the page is written without them', async () => {
    const response = await backend.put(`/pages/${pageId}`, { id: pageId, name: 'Page with slots', slots: { main: [first, second] } });

    expect(response.status).toBe(200);
    expect((await backend.get(`/items/${third.id}`)).status).toBe(404);
    expect((await backend.get(`/items/${first.id}`)).status).toBe(200);
  });

  test('are rejected in a slot the type does not define, naming the defined slots', async () => {
    const response = await backend.put(`/pages/${pageId}`, { id: pageId, slots: { footer: [text('x')] } });

    expect(response.status).toBe(400);
    expect(response.body.violations).toEqual([{
      id: pageId,
      location: '/slots/footer',
      message: 'slot "footer" is not defined for page type "default"; defined slots: main'
    }]);
  });

  test('nested in an embedded item are removed with the page', async () => {
    const nestedPageId = uuidv4();
    const [inner1, inner2] = [text('inner 1'), text('inner 2')];
    const list = { id: uuidv4(), type: 'list', data: { layout: 'grid' }, slots: { entries: [inner1, inner2] } };
    expect((await backend.post('/pages', { id: nestedPageId, slots: { main: [list] } })).status).toBe(201);

    expect((await backend.delete(`/pages/${nestedPageId}`)).status).toBe(204);

    for (const id of [list.id, inner1.id, inner2.id]) {
      expect((await backend.get(`/items/${id}`)).status).toBe(404);
    }
  });
});

describe('Independent items and references', () => {
  const shared = text('shared, first version');
  const other = text('other');
  const pageOne = uuidv4();
  const pageTwo = uuidv4();

  beforeAll(async () => {
    expect((await backend.post('/items', shared)).status).toBe(201);
    expect((await backend.post('/items', other)).status).toBe(201);
  });

  afterAll(async () => {
    await backend.delete(`/pages/${pageOne}`);
    await backend.delete(`/pages/${pageTwo}`);
    await backend.delete(`/items/${other.id}`);
  });

  test('one item can be referenced from two pages and is replaced for both', async () => {
    expect((await backend.post('/pages', { id: pageOne, slots: { main: [{ ref: shared.id }, { ref: other.id }] } })).status).toBe(201);
    expect((await backend.post('/pages', { id: pageTwo, slots: { main: [{ ref: shared.id }] } })).status).toBe(201);

    expect((await backend.put(`/items/${shared.id}`, { ...shared, data: { text: 'shared, second version' } })).status).toBe(200);

    expect((await backend.get(`/pages/${pageOne}`)).body.slots.main).toEqual([{ ref: shared.id }, { ref: other.id }]);
    expect((await backend.get(`/pages/${pageTwo}`)).body.slots.main).toEqual([{ ref: shared.id }]);
    expect((await backend.get(`/items/${shared.id}`)).body.data.text).toBe('shared, second version');
  });

  test('a reference to an unknown item is rejected with its id', async () => {
    const [missing, id] = [uuidv4(), uuidv4()];

    const response = await backend.post('/pages', { id, slots: { main: [{ ref: missing }] } });

    expect(response.status).toBe(400);
    expect(response.body.violations).toEqual([{ id, location: '/slots/main/0/ref', message: `item ${missing} is not stored` }]);
  });

  test('removing an item removes its references and keeps the other entries in order', async () => {
    expect((await backend.delete(`/items/${shared.id}`)).status).toBe(204);

    expect((await backend.get(`/pages/${pageOne}`)).body.slots.main).toEqual([{ ref: other.id }]);
    expect((await backend.get(`/pages/${pageTwo}`)).body.slots.main).toEqual([]);
  });

  test('an item that would contain itself is rejected', async () => {
    const response = await backend.put(`/items/${other.id}`, { ...other, type: 'list', slots: { entries: [{ ref: other.id }] } });

    expect(response.status).toBe(400);
    expect(response.body.violations[0].location).toBe('/slots/entries/0/ref');
  });
});
