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
import { createFilesBackendRouter, createFilesDeliveryRouter, exceptFileUploads, byteRange, UNSATISFIABLE, FILE_CACHE_CONTROL, SVG_POLICY, FILE_POLICY } from '../../../src/routers/filesRouter.js';
import { FileStore } from '../../../src/services/files/file-store.js';
import { SqliteRepository } from '../../../src/services/storage/sqlite-repository.js';
import config from '../../../src/config.js';

const digestOf = content => createHash('sha256').update(content).digest('hex');

describe('Files routers', () => {
  let directory;
  let repository;
  let app;
  let store;
  const key = config.api.key;

  beforeEach(async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), 'files-router-'));
    repository = new SqliteRepository();
    store = new FileStore({ db: repository.db, directory, maxSize: 64, types: new Set(['image/jpeg', 'image/svg+xml', 'application/json', 'video/mp4']), retention: 1000 });
    app = express();
    app.use(exceptFileUploads(express.json(), '/api/v1/backend/files'));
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

  describe('content security policy', () => {
    /** Delivery alone, with the given settings, over the files put through the backend app. */
    const deliveryWith = settings => express().use(createFilesDeliveryRouter(store, settings));
    const svg = () => `/files/${digestOf('<svg/>')}/logo.svg`;
    const jpeg = () => `/files/${digestOf('jpeg')}/photo.jpg`;

    beforeEach(async () => {
      await put('<svg/>', 'image/svg+xml');
      await put('jpeg');
    });

    test('SVG files carry the enforced SVG policy in every mode', async () => {
      for (const mode of ['off', 'report-only', 'enforce']) {
        const response = await request(deliveryWith({ mode, reportUri: null })).get(svg());
        expect(response.headers['content-security-policy']).toBe(SVG_POLICY);
        expect(response.headers['content-security-policy-report-only']).toBeUndefined();
      }
      expect(SVG_POLICY).toContain('sandbox');
      expect(SVG_POLICY).toContain("default-src 'none'");
    });

    test('other files carry the file policy in the chosen mode, with the report target', async () => {
      const reported = await request(deliveryWith({ mode: 'report-only', reportUri: null })).get(jpeg());
      expect(reported.headers['content-security-policy-report-only']).toBe(FILE_POLICY);
      expect(reported.headers['content-security-policy']).toBeUndefined();

      const enforced = await request(deliveryWith({ mode: 'enforce', reportUri: 'https://reports.example.org/csp' })).get(jpeg());
      expect(enforced.headers['content-security-policy']).toBe(`${FILE_POLICY}; report-uri https://reports.example.org/csp`);

      const off = await request(deliveryWith({ mode: 'off', reportUri: null })).get(jpeg());
      expect(off.headers['content-security-policy']).toBeUndefined();
      expect(off.headers['content-security-policy-report-only']).toBeUndefined();
    });

    test('without settings, other files carry no policy', async () => {
      const response = await request(app).get(jpeg());
      expect(response.headers['content-security-policy']).toBeUndefined();
      expect(response.headers['content-security-policy-report-only']).toBeUndefined();
    });
  });

  test('unknown digests and malformed paths answer 404; other paths and methods pass on', async () => {
    for (const address of [`/files/${digestOf('absent')}/x.jpg`, '/files/abc/x.jpg', `/files/${digestOf('absent')}`, `/files/${digestOf('absent')}/a/b`]) {
      expect((await request(app).get(address)).status).toBe(404);
    }
    expect((await request(app).get('/about')).text).toBe('next');
    expect((await request(app).post(`/files/${digestOf('a')}/x`)).text).toBe('next');
  });

  test('a JSON file is uploaded as it is, while the list of missing files is still read as JSON', async () => {
    const content = '{"jobs":[1,2,3]}';

    // a string, as the test client would serialise a Buffer to JSON for this type
    const response = await request(app).put(`/api/v1/backend/files/${digestOf(content)}`).set('X-Api-Key', key).set('Content-Type', 'application/json').send(content);

    expect(response.status).toBe(201);
    expect(response.body).toEqual({ digest: digestOf(content), type: 'application/json', size: content.length });
    expect((await request(app).get(`/files/${digestOf(content)}/jobs.json`)).text).toBe(content);
    const asked = await request(app).post('/api/v1/backend/files/missing').set('X-Api-Key', key).send({ digests: [digestOf(content)] });
    expect(asked.body).toEqual({ missing: [] });
  });

  test('a single byte range is answered with 206 and that part', async () => {
    const content = '0123456789abcdef';
    await put(content, 'video/mp4');
    const address = `/files/${digestOf(content)}/clip.mp4`;
    const ranged = header => request(app).get(address).set('Range', header);

    const part = await ranged('bytes=2-5');
    expect(part.status).toBe(206);
    expect(part.headers['content-range']).toBe('bytes 2-5/16');
    expect(part.headers['content-length']).toBe('4');
    expect(part.body.toString()).toBe('2345');
    expect((await ranged('bytes=10-')).body.toString()).toBe('abcdef');
    expect((await ranged('bytes=-3')).body.toString()).toBe('def');
    expect((await ranged('bytes=14-99')).body.toString()).toBe('ef');
    expect((await request(app).get(address)).headers['accept-ranges']).toBe('bytes');

    const beyond = await ranged('bytes=16-');
    expect(beyond.status).toBe(416);
    expect(beyond.headers['content-range']).toBe('bytes */16');

    expect((await ranged('bytes=0-1,4-5')).status).toBe(200);
    expect((await request(app).get(address).set('Range', 'bytes=2-5').set('If-Range', '"other"')).status).toBe(200);
    expect((await request(app).get(address).set('Range', 'bytes=2-5').set('If-Range', `"${digestOf(content)}"`)).status).toBe(206);
    const head = await request(app).head(address).set('Range', 'bytes=0-9');
    expect(head.status).toBe(206);
    expect(head.headers['content-length']).toBe('10');
  });

  test('byte ranges as RFC 9110 defines them for one range', () => {
    expect(byteRange(undefined, 10)).toBeNull();
    expect(byteRange('bytes=0-0', 10)).toEqual({ start: 0, end: 0 });
    expect(byteRange('bytes=5-2', 10)).toBeNull();
    expect(byteRange('bytes=-', 10)).toBeNull();
    expect(byteRange('items=0-1', 10)).toBeNull();
    expect(byteRange('bytes=-20', 10)).toEqual({ start: 0, end: 9 });
    expect(byteRange('bytes=-0', 10)).toBe(UNSATISFIABLE);
    expect(byteRange('bytes=10-', 10)).toBe(UNSATISFIABLE);
  });
});
