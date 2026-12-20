/**
 * Unit tests for ItemsMiddleware
 */
import { v4 as uuidv4 } from 'uuid';
import { describe, test, beforeEach, jest, expect } from '@jest/globals';
import ItemsMiddleware from '../../../src/middleware/items.js';
import { ContentStore } from '../../../src/services/content/content-store.js';
import { TypeRegistry } from '../../../src/services/types/type-registry.js';

const mockLogger = {
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn()
};

const mockRequest = (body = {}, params = {}) => ({ body, params });

const mockResponse = () => {
  const res = {};
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  res.send = jest.fn().mockReturnValue(res);
  return res;
};

const registry = new TypeRegistry([
  { name: 'default', kind: 'page', slots: { main: {} } },
  { name: 'text', kind: 'item', schema: { type: 'object', required: ['text'], properties: { text: { type: 'string' } } } }
]);

const text = (value, id = uuidv4()) => ({ id, type: 'text', data: { text: value } });

describe('Items Middleware', () => {
  let store;
  let itemsMiddleware;

  beforeEach(async () => {
    jest.clearAllMocks();
    store = new ContentStore(registry);
    itemsMiddleware = new ItemsMiddleware(mockLogger, store);
  });

  const embedInPage = async (item) => {
    const pageId = uuidv4();
    const { plan } = await store.preparePageSlots({ id: pageId, type: 'default', slots: { main: [item] } });
    await store.repository.replacePage({ id: pageId, type: 'default' }, plan);
    return pageId;
  };

  test('createItem stores a valid item and returns 201', async () => {
    const item = text('hello');
    const res = mockResponse();

    await itemsMiddleware.createItem(mockRequest(item), res);

    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith({ success: true, id: item.id, fingerprint: expect.stringMatching(/^sha256:/) });
    expect(await itemsMiddleware.getItem(item.id)).toEqual({ ...item, slots: {} });
  });

  test('createItem returns every violation with its location; without a valid id, none is named', async () => {
    const res = mockResponse();

    await itemsMiddleware.createItem(mockRequest({ id: 'not-a-uuid' }), res);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      error: 'Invalid item',
      violations: [
        { location: '/id', message: 'id must be a UUID' },
        { location: '/type', message: 'type is required' }
      ]
    });
  });

  test('createItem names an undefined type', async () => {
    const res = mockResponse();

    const id = uuidv4();
    await itemsMiddleware.createItem(mockRequest({ id, type: 'unknown' }), res);

    expect(res.json).toHaveBeenCalledWith({
      error: 'Invalid item',
      violations: [{ id, location: '/type', message: 'undefined item type "unknown"' }]
    });
  });

  test('createItem and updateItem answer a write to an embedded item with 409', async () => {
    const item = text('embedded');
    const pageId = await embedInPage(item);

    for (const handler of [itemsMiddleware.createItem, itemsMiddleware.updateItem]) {
      const res = mockResponse();
      await handler.call(itemsMiddleware, mockRequest({ ...item, data: { text: 'changed' } }, { id: item.id }), res);

      expect(res.status).toHaveBeenCalledWith(409);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ holder: { kind: 'page', id: pageId } }));
    }
    expect((await itemsMiddleware.getItem(item.id)).data).toEqual({ text: 'embedded' });
  });

  test('updateItem replaces an existing item and returns 200', async () => {
    const item = text('first');
    await itemsMiddleware.createItem(mockRequest(item), mockResponse());
    const res = mockResponse();

    await itemsMiddleware.updateItem(mockRequest({ ...item, data: { text: 'second' } }, { id: item.id }), res);

    expect(res.status).toHaveBeenCalledWith(200);
    expect((await itemsMiddleware.getItem(item.id)).data).toEqual({ text: 'second' });
  });

  test('updateItem returns 404 for an item that is not stored', async () => {
    const item = text('missing');
    const res = mockResponse();

    await itemsMiddleware.updateItem(mockRequest(item, { id: item.id }), res);

    expect(res.status).toHaveBeenCalledWith(404);
  });

  test('deleteItem removes the item and returns 204', async () => {
    const item = text('gone');
    await itemsMiddleware.createItem(mockRequest(item), mockResponse());
    const res = mockResponse();

    await itemsMiddleware.deleteItem(mockRequest({}, { id: item.id }), res);

    expect(res.status).toHaveBeenCalledWith(204);
    expect(await itemsMiddleware.getItem(item.id)).toBeNull();
  });

  test('deleteItem returns 404 for an item that is not stored and 409 for an embedded item', async () => {
    const missing = mockResponse();
    await itemsMiddleware.deleteItem(mockRequest({}, { id: uuidv4() }), missing);
    const item = text('embedded');
    await embedInPage(item);
    const embedded = mockResponse();
    await itemsMiddleware.deleteItem(mockRequest({}, { id: item.id }), embedded);

    expect(missing.status).toHaveBeenCalledWith(404);
    expect(embedded.status).toHaveBeenCalledWith(409);
  });

  test('handleGetItem returns the item or 404', async () => {
    const item = text('read me');
    await itemsMiddleware.createItem(mockRequest(item), mockResponse());
    const found = mockResponse();
    const missing = mockResponse();

    await itemsMiddleware.handleGetItem(mockRequest({}, { id: item.id }), found);
    await itemsMiddleware.handleGetItem(mockRequest({}, { id: uuidv4() }), missing);

    expect(found.status).toHaveBeenCalledWith(200);
    expect(found.json).toHaveBeenCalledWith({ ...item, slots: {} });
    expect(missing.status).toHaveBeenCalledWith(404);
  });

  test('getAllItems lists embedded and independent items', async () => {
    const independent = text('independent');
    const embedded = text('embedded');
    await itemsMiddleware.createItem(mockRequest(independent), mockResponse());
    await embedInPage(embedded);
    const res = mockResponse();

    await itemsMiddleware.getAllItems(mockRequest(), res);

    expect(res.json.mock.calls[0][0].map(item => item.id).sort()).toEqual([independent.id, embedded.id].sort());
  });

  test('getRouter returns the router', async () => {
    expect(await itemsMiddleware.getRouter()).toBeDefined();
  });
});
