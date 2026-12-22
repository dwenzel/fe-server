/**
 * Unit tests for upload and delivery of managed files
 */
import { createHash } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import request from 'supertest';
import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import { createFilesBackendRouter, createFilesDeliveryRouter, FILE_CACHE_CONTROL } from '../../../src/routers/filesRouter.js';
import { FileStore } from '../../../src/services/files/file-store.js';
import { SqliteRepository } from '../../../src/services/storage/sqlite-repository.js';
import config from '../../../src/config.js';

const digestOf = content => createHash('sha256').update(content).digest('hex');

describe('Files routers', () => {
  let directory;
  let repository;
  let app;
  const key = config.api.key;

  beforeEach(async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), 'files-router-'));
    repository = new SqliteRepository();
    const store = new FileStore({ db: repository.db, directory, maxSize: 64, types: new Set(['image/jpeg', 'image/svg+xml']), retention: 1000 });
    app = express();
    app.use(express.json());
    app.use('/api/v1/backend/files', createFilesBackendRouter(store));
    app.use(createFilesDeliveryRouter(store));
    app.use((req, res) => res.status(200).type('text').send('next'));
  });

  afterEach(async () => {
    repository.close();
    await rm(directory, { recursive: true, force: true });
  });

  const put = (content, type = 'image/jpeg', digest = digestOf(content)) =>
    request(app).put(`/api/v1/backend/files/${digest}`).set('X-Api-Key', key).set('Content-Type', type).send(Buffer.from(content));

  test('upload: 201, then 200 for the same file', async () => {
    const first = await put('jpeg');
    const second = await put('jpeg');

    expect(first.status).toBe(201);
    expect(first.body).toEqual({ digest: digestOf('jpeg'), type: 'image/jpeg', size: 4 });
    expect(second.status).toBe(200);
  });

  test('upload: refusals with their status', async () => {
    expect((await put('jpeg', 'image/jpeg', digestOf('other'))).status).toBe(400);
    expect((await put('html', 'text/html')).status).toBe(415);
    expect((await put('x'.repeat(65))).status).toBe(413);
    expect((await request(app).put(`/api/v1/backend/files/${digestOf('a')}`).set('Content-Type', 'image/jpeg').send(Buffer.from('a'))).status).toBe(401);
  });

  test('missing files and HEAD', async () => {
    await put('held');

    const response = await request(app).post('/api/v1/backend/files/missing').set('X-Api-Key', key).send({ digests: [digestOf('held'), digestOf('absent')] });

    expect(response.body).toEqual({ missing: [digestOf('absent')] });
    expect((await request(app).post('/api/v1/backend/files/missing').set('X-Api-Key', key).send({ digests: 'no' })).status).toBe(400);
    expect((await request(app).head(`/api/v1/backend/files/${digestOf('held')}`).set('X-Api-Key', key)).status).toBe(200);
    expect((await request(app).head(`/api/v1/backend/files/${digestOf('absent')}`).set('X-Api-Key', key)).status).toBe(404);
  });

  test('delivery with media type, length, caching and ETag; any name', async () => {
    await put('jpeg bytes');
    const digest = digestOf('jpeg bytes');

    const response = await request(app).get(`/files/${digest}/any-name.jpg`);

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toBe('image/jpeg');
    expect(response.headers['content-length']).toBe('10');
    expect(response.headers['cache-control']).toBe(FILE_CACHE_CONTROL);
    expect(response.headers.etag).toBe(`"${digest}"`);
    expect(response.body.toString()).toBe('jpeg bytes');
    expect((await request(app).get(`/files/${digest}/x`).set('If-None-Match', `"${digest}"`)).status).toBe(304);
    expect((await request(app).head(`/files/${digest}/x`)).status).toBe(200);
  });

  test('SVG is delivered with a policy that blocks scripts', async () => {
    await put('<svg/>', 'image/svg+xml');

    const response = await request(app).get(`/files/${digestOf('<svg/>')}/logo.svg`);

    expect(response.headers['content-security-policy']).toContain('sandbox');
    expect(response.headers['content-security-policy']).toContain("default-src 'none'");
  });

  test('unknown digests and malformed paths answer 404; other paths and methods pass on', async () => {
    for (const address of [`/files/${digestOf('absent')}/x.jpg`, '/files/abc/x.jpg', `/files/${digestOf('absent')}`, `/files/${digestOf('absent')}/a/b`]) {
      expect((await request(app).get(address)).status).toBe(404);
    }
    expect((await request(app).get('/about')).text).toBe('next');
    expect((await request(app).post(`/files/${digestOf('a')}/x`)).text).toBe('next');
  });
});
