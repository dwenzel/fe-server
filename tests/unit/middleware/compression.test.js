/**
 * Unit tests for response compression
 */
import express from 'express';
import http from 'http';
import fs from 'fs';
import os from 'os';
import path from 'path';
import zlib from 'zlib';
import { describe, test, expect, beforeAll, afterAll } from '@jest/globals';
import { createCompression, chosenEncoding } from '../../../src/middleware/compression.js';

const PAGE = `<!DOCTYPE html><html><body>${'<p>Energy and efficiency</p>'.repeat(200)}</body></html>`;
const SVG = `<svg xmlns="http://www.w3.org/2000/svg">${'<rect width="1" height="1"/>'.repeat(100)}</svg>`;

/** Requests a path with headers and returns status, headers and the raw body bytes. */
const fetchRaw = (server, route, headers = {}, method = 'GET') => new Promise((resolve, reject) => {
  const { port } = server.address();
  http.request({ port, path: route, method, headers }, (res) => {
    const chunks = [];
    res.on('data', chunk => chunks.push(chunk));
    res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
  }).on('error', reject).end();
});

const decoded = ({ headers, body }) => {
  switch (headers['content-encoding']) {
    case 'br': return zlib.brotliDecompressSync(body).toString();
    case 'gzip': return zlib.gunzipSync(body).toString();
    default: return body.toString();
  }
};

describe('Response compression', () => {
  let directory;
  let servers;

  const serve = (settings, configure = () => {}) => {
    const app = express();
    configure(app);
    const compress = createCompression({ enabled: true, threshold: 1024, level: 6, ...settings });
    if (compress) {
      app.use(compress);
    }
    app.get('/page', (req, res) => res.type('html').send(PAGE));
    app.get('/small', (req, res) => res.json({ ok: true }));
    app.get('/encoded', (req, res) => res.set('Content-Encoding', 'gzip').type('html').send(zlib.gzipSync(PAGE)));
    app.use(express.static(directory));
    return new Promise((resolve) => {
      const server = app.listen(0, () => resolve(server));
      servers.push(server);
    });
  };

  beforeAll(() => {
    servers = [];
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'compression-'));
    fs.writeFileSync(path.join(directory, 'logo.svg'), SVG);
    fs.writeFileSync(path.join(directory, 'photo.jpg'), Buffer.alloc(4096, 7));
  });

  afterAll(async () => {
    await Promise.all(servers.map(server => new Promise(resolve => server.close(resolve))));
    fs.rmSync(directory, { recursive: true, force: true });
  });

  test('a page is compressed with brotli when the client accepts it, with Vary and the same content', async () => {
    const server = await serve();
    const response = await fetchRaw(server, '/page', { 'Accept-Encoding': 'gzip, deflate, br' });

    expect(response.headers['content-encoding']).toBe('br');
    expect(response.headers.vary).toMatch(/Accept-Encoding/);
    expect(response.body.length).toBeLessThan(PAGE.length / 4);
    expect(decoded(response)).toBe(PAGE);
  });

  test('gzip when the client accepts only gzip', async () => {
    const server = await serve();
    const response = await fetchRaw(server, '/logo.svg', { 'Accept-Encoding': 'gzip' });

    expect(response.headers['content-encoding']).toBe('gzip');
    expect(decoded(response)).toBe(SVG);
  });

  test('uncompressed without Accept-Encoding, with identity, and below the threshold', async () => {
    const server = await serve();

    for (const headers of [{}, { 'Accept-Encoding': 'identity' }]) {
      const response = await fetchRaw(server, '/page', headers);
      expect(response.headers['content-encoding']).toBeUndefined();
      expect(response.body.toString()).toBe(PAGE);
    }
    expect((await fetchRaw(server, '/small', { 'Accept-Encoding': 'gzip' })).headers['content-encoding']).toBeUndefined();
  });

  test('the threshold is configurable', async () => {
    const server = await serve({ threshold: 0 });
    expect((await fetchRaw(server, '/small', { 'Accept-Encoding': 'gzip' })).headers['content-encoding']).toBe('gzip');
  });

  test('images and responses that are already encoded are left as they are', async () => {
    const server = await serve();

    const image = await fetchRaw(server, '/photo.jpg', { 'Accept-Encoding': 'gzip, br' });
    expect(image.headers['content-encoding']).toBeUndefined();
    expect(image.body.equals(Buffer.alloc(4096, 7))).toBe(true);

    const encoded = await fetchRaw(server, '/encoded', { 'Accept-Encoding': 'br' });
    expect(encoded.headers['content-encoding']).toBe('gzip');
    expect(decoded(encoded)).toBe(PAGE);
  });

  test('a byte range is answered with 206 and the uncompressed bytes', async () => {
    const server = await serve();
    const response = await fetchRaw(server, '/logo.svg', { 'Accept-Encoding': 'gzip, br', Range: 'bytes=0-99' });

    expect(response.status).toBe(206);
    expect(response.headers['content-encoding']).toBeUndefined();
    expect(response.headers['content-range']).toBe(`bytes 0-99/${SVG.length}`);
    expect(response.body.toString()).toBe(SVG.slice(0, 100));
  });

  test('HEAD is not compressed', async () => {
    const server = await serve();
    const response = await fetchRaw(server, '/page', { 'Accept-Encoding': 'br' }, 'HEAD');
    expect(response.headers['content-encoding']).toBeUndefined();
  });

  test('a compressed response carries a weak entity tag, and conditional requests still match', async () => {
    const server = await serve({}, app => app.set('etag', 'strong'));
    const plain = await fetchRaw(server, '/page');
    const compressed = await fetchRaw(server, '/page', { 'Accept-Encoding': 'br' });

    expect(plain.headers.etag).toMatch(/^"/);
    expect(compressed.headers.etag).toBe(`W/${plain.headers.etag}`);
    expect((await fetchRaw(server, '/page', { 'Accept-Encoding': 'br', 'If-None-Match': compressed.headers.etag })).status).toBe(304);
  });

  test('off: no middleware, nothing compressed', async () => {
    expect(createCompression({ enabled: false, threshold: 1024, level: 6 })).toBeNull();
    const server = await serve({ enabled: false });
    expect((await fetchRaw(server, '/page', { 'Accept-Encoding': 'br' })).headers['content-encoding']).toBeUndefined();
  });

  describe('chosenEncoding', () => {
    const settings = { enabled: true, threshold: 1024 };
    const req = acceptEncoding => ({ get: name => (name === 'Accept-Encoding' ? acceptEncoding : undefined) });

    test('prefers brotli, falls back to gzip, else none', () => {
      expect(chosenEncoding(req('gzip, deflate, br'), 5000, settings)).toBe('br');
      expect(chosenEncoding(req('gzip'), 5000, settings)).toBe('gzip');
      expect(chosenEncoding(req('br;q=0.5, gzip'), 5000, settings)).toBe('gzip');
      expect(chosenEncoding(req('deflate'), 5000, settings)).toBeNull();
      expect(chosenEncoding(req('identity'), 5000, settings)).toBeNull();
      expect(chosenEncoding(req('*'), 5000, settings)).toBe('br');
      expect(chosenEncoding(req('*, br;q=0'), 5000, settings)).toBe('gzip');
      expect(chosenEncoding(req('GZIP;q=0.8, BR;q=0.9'), 5000, settings)).toBe('br');
      expect(chosenEncoding(req(undefined), 5000, settings)).toBeNull();
    });

    test('none below the threshold or when compression is off', () => {
      expect(chosenEncoding(req('br'), 1023, settings)).toBeNull();
      expect(chosenEncoding(req('br'), 5000, { ...settings, enabled: false })).toBeNull();
    });
  });
});
