import {afterAll, describe, expect, test} from "@jest/globals";
import request from 'supertest';
import { v4 as uuidv4 } from 'uuid';

const API_URL = process.env.API_URL || 'http://localhost:8080';
const API_KEY = process.env.API_KEY || 'test-api-key';

describe('Integration Tests', () => {
  // Test data
  const pageId = uuidv4();
  const page = {
    id: pageId,
    name: 'Integration Test Page',
    metadata: {
      title: 'Integration Test Page',
      description: 'A page for integration testing',
      keywords: ['integration', 'test']
    }
  };

  const items = [
    {
      id: uuidv4(),
      name: 'First Item',
      type: 'list',
      data: { layout: 'grid', text: '<p>First item content</p>' },
      slots: { entries: [] } // Will refer to the nested item
    },
    {
      id: uuidv4(),
      name: 'Second Item',
      type: 'dynamic',
      data: { text: '<p>Second item content</p>' }
    },
    {
      id: uuidv4(),
      name: 'Nested Item',
      type: 'news',
      data: { date: '2026-12-19', text: '<p>Nested item content</p>' }
    }
  ];

  // Clean up after tests
  afterAll(async () => {
    // Try to delete items first
    for (const item of items) {
      await request(API_URL)
        .delete(`/api/v1/backend/items/${item.id}`)
        .set('X-Api-Key', API_KEY);
    }

    // Then delete the page
    await request(API_URL)
      .delete(`/api/v1/backend/pages/${pageId}`)
      .set('X-Api-Key', API_KEY);
  });

  test('Create a page and independent items placed through slots and references', async () => {
    // 1. Create the page
    const pageResponse = await request(API_URL)
      .post('/api/v1/backend/pages')
      .set('X-Api-Key', API_KEY)
      .send(page);

    expect(pageResponse.status).toBe(201);

    // 2. Create the nested item first, then the item that refers to it, then the second item
    items[0].slots.entries = [{ ref: items[2].id }];
    for (const item of [items[2], items[0], items[1]]) {
      const response = await request(API_URL)
        .post('/api/v1/backend/items')
        .set('X-Api-Key', API_KEY)
        .send(item);

      expect(response.status).toBe(201);
    }

    // 3. Update the page with references to the first two items
    const updatedPage = {
      ...page,
      name: 'Updated Integration Test Page',
      slots: { main: [{ ref: items[0].id }, { ref: items[1].id }] }
    };

    const updatePageResponse = await request(API_URL)
      .put(`/api/v1/backend/pages/${pageId}`)
      .set('X-Api-Key', API_KEY)
      .send(updatedPage);

    expect(updatePageResponse.status).toBe(200);

    const stored = await request(API_URL)
      .get(`/api/v1/backend/pages/${pageId}`)
      .set('X-Api-Key', API_KEY);
    expect(stored.body.slots).toEqual({ main: [{ ref: items[0].id }, { ref: items[1].id }] });
  });

  test('Delete operations should fail with 404 after items are deleted', async () => {
    // 1. Delete the first item
    const deleteResponse = await request(API_URL)
      .delete(`/api/v1/backend/items/${items[0].id}`)
      .set('X-Api-Key', API_KEY);

    expect(deleteResponse.status).toBe(204);

    // 2. Second delete should fail with 404
    const secondDeleteResponse = await request(API_URL)
      .delete(`/api/v1/backend/items/${items[0].id}`)
      .set('X-Api-Key', API_KEY);

    expect(secondDeleteResponse.status).toBe(404);

    // 3. Update should also fail with 404
    const updateResponse = await request(API_URL)
      .put(`/api/v1/backend/items/${items[0].id}`)
      .set('X-Api-Key', API_KEY)
      .send(items[0]);

    expect(updateResponse.status).toBe(404);
  });

  test('API Key validation should be consistent across endpoints', async () => {
    // Check all endpoints require API key
    const endpoints = [
      { method: 'post', url: '/api/v1/backend/pages' },
      { method: 'put', url: `/api/v1/backend/pages/${pageId}` },
      { method: 'delete', url: `/api/v1/backend/pages/${pageId}` },
      { method: 'post', url: '/api/v1/backend/items' },
      { method: 'put', url: `/api/v1/backend/items/${items[1].id}` },
      { method: 'delete', url: `/api/v1/backend/items/${items[1].id}` }
    ];

    for (const endpoint of endpoints) {
      const requestWithoutKey = request(API_URL)[endpoint.method](endpoint.url);

      // Add a body for POST and PUT requests
      if (endpoint.method === 'post' || endpoint.method === 'put') {
        requestWithoutKey.send(endpoint.method === 'post' ? page : items[1]);
      }

      const response = await requestWithoutKey;
      expect(response.status).toBe(401);
    }
  });
});
