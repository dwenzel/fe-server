import request from 'supertest';
import { v4 as uuidv4 } from 'uuid';
import {expect, test, describe} from "@jest/globals";

// Replace API_URL and API_KEY with the actual server URL when deployed
// For local development, you'll need to start the server separately before running tests
const API_URL = process.env.API_URL || 'http://localhost:8080';
const API_KEY = process.env.API_KEY || 'test-api-key';

describe('Pages API (old)', () => {
  let pageId;

  // Test data
  const newPage = {
    id: uuidv4(),
    name: 'Test Page',
    attributes: {
      layout: 'default',
      visible: 1,
      status: 'Option1'
    },
    metadata: {
      title: 'Test Page',
      description: 'A test page',
      robots: 'index,follow',
      keywords: ['test', 'page']
    }
  };

  const updatedPage = {
    ...newPage,
    name: 'Updated Test Page',
    metadata: {
      ...newPage.metadata,
      title: 'Updated Test Page'
    }
  };

  // Tests
  test('POST /backend/pages - Create a new page', async () => {
    const response = await request(API_URL)
      .post('/api/v1/backend/pages')
      .set('X-Api-Key', API_KEY)
      .send(newPage);

    expect(response.status).toBe(201);
    pageId = newPage.id;
  });

  test('a translation is stored and delivered with translationOf, before its original exists', async () => {
    const original = uuidv4();
    const translation = { id: uuidv4(), name: 'Translation', locale: 'en-US', translationOf: original };
    try {
      const written = await request(API_URL).post('/api/v1/backend/pages').set('X-Api-Key', API_KEY).send(translation);
      expect(written.status).toBe(201);

      const read = await request(API_URL).get(`/api/v1/pages/${translation.id}`).set('Accept', 'application/json');
      expect(read.status).toBe(200);
      expect(read.body.translationOf).toBe(original);

      const itself = await request(API_URL).put(`/api/v1/backend/pages/${translation.id}`).set('X-Api-Key', API_KEY).send({ ...translation, translationOf: translation.id });
      expect(itself.status).toBe(400);
      expect(itself.body.violations.map(v => v.location)).toEqual(['/translationOf']);
    } finally {
      await request(API_URL).delete(`/api/v1/backend/pages/${translation.id}`).set('X-Api-Key', API_KEY);
    }
  });

  test('PUT /backend/pages/{id} - Update a page', async () => {
    const response = await request(API_URL)
      .put(`/api/v1/backend/pages/${pageId}`)
      .set('X-Api-Key', API_KEY)
      .send(updatedPage);

    expect(response.status).toBe(200);
  });

  test('PUT /backend/pages/{id} - Should return 404 for non-existent page', async () => {
    const nonExistentId = uuidv4();
    const response = await request(API_URL)
      .put(`/api/v1/backend/pages/${nonExistentId}`)
      .set('X-Api-Key', API_KEY)
      .send({
        ...updatedPage,
        id: nonExistentId
      });

    expect(response.status).toBe(404);
  });

  test('PUT /backend/pages/{id} - Should return 401 without API key', async () => {
    const response = await request(API_URL)
      .put(`/api/v1/backend/pages/${pageId}`)
      .send(updatedPage);

    expect(response.status).toBe(401);
  });

  test('DELETE /backend/pages/{id} - Delete a page', async () => {
    const response = await request(API_URL)
      .delete(`/api/v1/backend/pages/${pageId}`)
      .set('X-Api-Key', API_KEY);

    expect(response.status).toBe(204);
  });

  test('DELETE /backend/pages/{id} - Should return 404 for non-existent page', async () => {
    const response = await request(API_URL)
      .delete(`/api/v1/backend/pages/${pageId}`)
      .set('X-Api-Key', API_KEY);

    expect(response.status).toBe(404);
  });
});
