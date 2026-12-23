/**
 * Functional tests for response compression and the compressed copies of the page cache.
 * The server under test runs with the example set, compression on and the page cache on
 * (the defaults). COMPRESSION=off is covered by the unit tests.
 */
import http from 'http';
import zlib from 'zlib';
import { createHash } from 'crypto';
import request from 'supertest';
import { v4 as uuidv4 } from 'uuid';
import { describe, test, expect, beforeAll, afterAll } from '@jest/globals';
import { rootPage } from '../fixtures/test-pages.js';

const API_URL = process.env.API_URL || 'http://localhost:8080';
const API_KEY = process.env.API_KEY || 'test-api-key';

const digestOf = content => createHash('sha256').update(content).digest('hex');

/** Requests a path and returns status, headers and the raw body bytes, without decoding. */
const fetchRaw = (route, headers = {}) => new Promise((resolve, reject) => {
  http.get(new URL(route, API_URL), { headers }, (res) => {
    const chunks = [];
    res.on('data', chunk => chunks.push(chunk));
    res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
  }).on('error', reject);
});

const decoded = ({ headers, body }) => {
  switch (headers['content-encoding']) {
    case 'br': return zlib.brotliDecompressSync(body).toString();
    case 'gzip': return zlib.gunzipSync(body).toString();
    default: return body.toString();
  }
};

describe('Response compression', () => {
  const backend = (method, route) => request(API_URL)[method](`/api/v1/backend${route}`).set('X-Api-Key', API_KEY);
  const run = uuidv4();
  const text = `<p>${'Energy efficiency in buildings and industry. '.repeat(80)}</p>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg"><!-- ${run} -->${'<rect width="1" height="1"/>'.repeat(100)}</svg>`;
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(4096, run.charCodeAt(0))]);
  const pdf = `%PDF-1.4 ${run} ${'stream '.repeat(400)}`;
  const created = [];
  let section;

  const createPage = async (slug, parent = section.id) => {
    const page = {
      id: uuidv4(),
      parent,
      slug,
      name: slug,
      type: 'default',
      slots: { main: [{ id: uuidv4(), type: 'text', data: { headline: 'Compression', text } }] }
    };
    expect((await backend('post', '/pages').send(page)).status).toBe(201);
    created.unshift(page.id);
    return `/${section ? `${section.slug}/` : ''}${slug}`;
  };

  beforeAll(async () => {
    if ((await backend('get', `/pages/${rootPage.id}`)).status === 404) {
      expect((await backend('post', '/pages').send(rootPage)).status).toBe(201);
    }
    section = { id: uuidv4(), parent: rootPage.id, slug: `compression-${run}`, name: 'Compression' };
    expect((await backend('post', '/pages').send(section)).status).toBe(201);
    created.push(section.id);
    for (const [content, type] of [[svg, 'image/svg+xml'], [png, 'image/png'], [pdf, 'application/pdf']]) {
      expect([200, 201]).toContain((await backend('put', `/files/${digestOf(content)}`).set('Content-Type', type).send(Buffer.from(content))).status);
    }
  });

  afterAll(async () => {
    for (const id of created) {
      await backend('delete', `/pages/${id}`);
    }
  });

  describe('as responses are sent', () => {
    test('a page is compressed with brotli or gzip as accepted, with Vary and the same content', async () => {
      const path = await createPage('sent');
      const plain = await fetchRaw(path, { Accept: 'text/html' });
      const brotli = await fetchRaw(path, { Accept: 'text/html', 'Accept-Encoding': 'gzip, deflate, br' });
      const gzip = await fetchRaw(path, { Accept: 'text/html', 'Accept-Encoding': 'gzip' });

      expect(plain.status).toBe(200);
      expect(plain.headers['content-encoding']).toBeUndefined();
      expect(brotli.headers['content-encoding']).toBe('br');
      expect(gzip.headers['content-encoding']).toBe('gzip');
      for (const response of [brotli, gzip]) {
        expect(response.headers.vary).toMatch(/Accept-Encoding/);
        expect(response.body.length).toBeLessThan(plain.body.length / 2);
        expect(decoded(response)).toBe(plain.body.toString());
      }
    });

    test('API responses are compressed', async () => {
      await createPage('api');
      const itemId = (await backend('get', `/pages/${created[0]}`)).body.slots.main[0].id;
      const response = await fetchRaw(`/api/v1/backend/items/${itemId}`, { 'X-Api-Key': API_KEY, 'Accept-Encoding': 'br' });

      expect(response.status).toBe(200);
      expect(response.headers['content-encoding']).toBe('br');
      expect(JSON.parse(decoded(response)).data.text).toBe(text);
    });

    test('small responses are not compressed', async () => {
      const response = await fetchRaw('/api/v1/health', { 'Accept-Encoding': 'gzip, br' });
      expect(response.headers['content-encoding']).toBeUndefined();
    });

    test('an SVG file is compressed; images and PDF files are not', async () => {
      const vector = await fetchRaw(`/files/${digestOf(svg)}/logo.svg`, { 'Accept-Encoding': 'gzip, br' });
      expect(vector.status).toBe(200);
      expect(vector.headers['content-encoding']).toBe('br');
      expect(decoded(vector)).toBe(svg);

      for (const [content, name] of [[png, 'picture.png'], [Buffer.from(pdf), 'report.pdf']]) {
        const response = await fetchRaw(`/files/${digestOf(content)}/${name}`, { 'Accept-Encoding': 'gzip, br' });
        expect(response.status).toBe(200);
        expect(response.headers['content-encoding']).toBeUndefined();
        expect(response.body.equals(Buffer.from(content))).toBe(true);
      }
    });

    test('byte ranges of files are answered with 206, uncompressed', async () => {
      for (const [content, name] of [[svg, 'logo.svg'], [pdf, 'report.pdf']]) {
        const response = await fetchRaw(`/files/${digestOf(content)}/${name}`, { 'Accept-Encoding': 'gzip, br', Range: 'bytes=0-99' });
        expect(response.status).toBe(206);
        expect(response.headers['content-encoding']).toBeUndefined();
        expect(response.headers['content-range']).toBe(`bytes 0-99/${Buffer.byteLength(content)}`);
        expect(response.body.toString()).toBe(content.slice(0, 100));
      }
    });
  });

  describe('pages from the page cache', () => {
    const page = (path, encoding) => fetchRaw(path, { Accept: 'text/html', ...(encoding ? { 'Accept-Encoding': encoding } : {}) });

    test('hits are sent from compressed copies in the accepted encoding, with the same content', async () => {
      const path = await createPage('kept');
      const miss = await page(path);
      expect(miss.headers['x-cache']).toBe('MISS');

      for (const encoding of ['br', 'br', 'gzip', 'gzip']) {
        const hit = await page(path, encoding);
        expect(hit.headers['x-cache']).toBe('HIT');
        expect(hit.headers['content-encoding']).toBe(encoding);
        expect(hit.headers.vary).toMatch(/Accept-Encoding/);
        expect(decoded(hit)).toBe(miss.body.toString());
      }
      const plain = await page(path);
      expect(plain.headers['x-cache']).toBe('HIT');
      expect(plain.headers['content-encoding']).toBeUndefined();
    });

    test('a write clears the copies: the next request renders again', async () => {
      const path = await createPage('written');
      await page(path);
      await page(path, 'gzip');

      await createPage(`other-${uuidv4()}`);
      const after = await page(path, 'gzip');

      expect(after.headers['x-cache']).toBe('MISS');
      expect(after.headers['content-encoding']).toBe('gzip');
    });
  });
});
