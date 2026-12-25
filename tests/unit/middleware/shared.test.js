/**
 * Unit tests for the shared data endpoints
 */
import { describe, test, expect, beforeEach, jest } from '@jest/globals';
import request from 'supertest';
import express from 'express';
import { SharedMiddleware } from '../../../src/middleware/shared.js';
import { SharedData } from '../../../src/services/content/shared-data.js';
import { MemoryRepository } from '../../../src/services/storage/memory-repository.js';

const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn() };
const KEY = { 'X-Api-Key': process.env.API_KEY };

describe('Shared data endpoints', () => {
  let app;
  let repository;

  beforeEach(() => {
    repository = new MemoryRepository();
    app = express();
    app.use(express.json());
    app.use('/shared', new SharedMiddleware(logger, new SharedData(repository, ['labels'])).getRouter());
  });

  const put = (path, body) => request(app).put(path).set(KEY).send(body);

  test('publishes a document with 201, replaces it with 200 and reads it back', async () => {
    expect((await put('/shared/labels', { more: 'more' })).status).toBe(201);
    const replaced = await put('/shared/labels', { more: 'read more' });

    expect(replaced.status).toBe(200);
    expect(replaced.body).toEqual({ name: 'labels' });
    expect((await request(app).get('/shared/labels').set(KEY)).body).toEqual({ more: 'read more' });
  });

  test('publishes per locale in canonical spelling; the documents are listed', async () => {
    const response = await put('/shared/labels?locale=de-de', { more: 'mehr' });
    await put('/shared/labels', { more: 'more' });

    expect(response.body).toEqual({ name: 'labels', locale: 'de-DE' });
    expect((await request(app).get('/shared/labels?locale=de-DE').set(KEY)).body).toEqual({ more: 'mehr' });
    expect((await request(app).get('/shared').set(KEY)).body).toEqual([{ name: 'labels' }, { name: 'labels', locale: 'de-DE' }]);
  });

  test('rejects a name the set does not list, and names those it lists', async () => {
    const response = await put('/shared/lables', { more: 'more' });

    expect(response.status).toBe(400);
    expect(response.body.error).toBe('lables is not shared data of the active template set; its shared names: labels');
    expect(await repository.listShared()).toEqual([]);
  });

  test('accepts the document errors, in which the source names its error pages, though the set does not list it', async () => {
    expect((await put('/shared/errors', { 404: 'a-page' })).status).toBe(201);
    expect((await put('/shared/errors?locale=en-US', { 404: 'another-page' })).body).toEqual({ name: 'errors', locale: 'en-US' });
    expect((await request(app).get('/shared/errors?locale=en-US').set(KEY)).body).toEqual({ 404: 'another-page' });
  });

  test('rejects a set without shared names, saying so', async () => {
    app = express();
    app.use(express.json());
    app.use('/shared', new SharedMiddleware(logger, new SharedData(repository)).getRouter());

    expect((await put('/shared/labels', {})).body.error).toBe('labels is not shared data of the active template set; its shared names: none');
  });

  test('rejects a document that is a list, or missing', async () => {
    expect((await put('/shared/labels', ['a list'])).body.error).toBe('a shared document must be a JSON object');
    expect((await request(app).put('/shared/labels').set(KEY)).status).toBe(400);
    expect(await repository.listShared()).toEqual([]);
  });

  test.each(['"a string"', 'null'])('a top-level %s is refused already by the JSON parser', async (body) => {
    const response = await request(app).put('/shared/labels').set(KEY).set('Content-Type', 'application/json').send(body);

    expect(response.status).toBe(400);
    expect(await repository.listShared()).toEqual([]);
  });

  test('rejects a malformed locale', async () => {
    const response = await put('/shared/labels?locale=de_DE', {});

    expect(response.status).toBe(400);
    expect(response.body.error).toMatch(/^locale must be a language/);
  });

  test('removes a document with 204; a missing one answers 404 when read or removed', async () => {
    await put('/shared/labels?locale=de-DE', { more: 'mehr' });

    expect((await request(app).delete('/shared/labels?locale=de-DE').set(KEY)).status).toBe(204);
    const read = await request(app).get('/shared/labels?locale=de-DE').set(KEY);
    expect(read.status).toBe(404);
    expect(read.body.error).toBe('No shared document labels for de-DE');
    expect((await request(app).delete('/shared/labels').set(KEY)).body.error).toBe('No shared document labels without locale');
  });

  test('requires the API key', async () => {
    expect((await request(app).get('/shared')).status).toBe(401);
    expect((await request(app).put('/shared/labels').send({})).status).toBe(401);
  });
});
