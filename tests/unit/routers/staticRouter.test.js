/**
 * Unit tests: static files of a template set, with and without the set hash in the address
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import express from 'express';
import request from 'supertest';
import { describe, test, expect, beforeAll, afterAll } from '@jest/globals';
import { createStaticRouter } from '../../../src/routers/staticRouter.js';
import { staticFilesOf, setHashOf } from '../../../src/services/templates/set-assets.js';
import { clientCacheFrom } from '../../../src/config/client-cache.js';

describe('Static router', () => {
  let root;
  let app;
  let hash;

  beforeAll(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'static-router-'));
    const files = {
      'css/site.css': 'body { font-family: text; } @font-face { src: url(../fonts/text.woff2); }',
      'fonts/text.woff2': 'font',
      'deadbeef00/a.png': 'png'
    };
    for (const [relative, content] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(root, relative)), { recursive: true });
      fs.writeFileSync(path.join(root, relative), content);
    }
    const staticFiles = staticFilesOf([root]);
    hash = setHashOf(staticFiles);
    const set = { manifest: { publicPath: '/assets/' }, staticDirectories: [root], staticFiles, hash };
    app = express();
    app.use(createStaticRouter(set, clientCacheFrom({})));
  });

  afterAll(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  test('a file with the current set hash is kept for a year', async () => {
    const response = await request(app).get(`/assets/${hash}/css/site.css`);

    expect(response.status).toBe(200);
    expect(response.text).toMatch(/font-family/);
    expect(response.headers['cache-control']).toBe('public, max-age=31536000, immutable');
  });

  test('a relative reference from a versioned stylesheet is versioned too', async () => {
    // url(../fonts/text.woff2) in /assets/<hash>/css/site.css resolves to /assets/<hash>/fonts/text.woff2
    const reference = new URL('../fonts/text.woff2', `http://host/assets/${hash}/css/site.css`).pathname;
    const response = await request(app).get(reference);

    expect(reference).toBe(`/assets/${hash}/fonts/text.woff2`);
    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('public, max-age=31536000, immutable');
  });

  test('an outdated set hash gets the current file with no-cache', async () => {
    const outdated = hash === '0000000000' ? '1111111111' : '0000000000';
    const response = await request(app).get(`/assets/${outdated}/css/site.css`);

    expect(response.status).toBe(200);
    expect(response.text).toMatch(/font-family/);
    expect(response.headers['cache-control']).toBe('no-cache');
  });

  test('an address without set hash gets the file with no-cache', async () => {
    const response = await request(app).get('/assets/css/site.css');

    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-cache');
  });

  test('a folder of the set that looks like a set hash is served as a folder', async () => {
    const response = await request(app).get('/assets/deadbeef00/a.png');

    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-cache');
  });

  test('a file the set does not contain answers 404, also with the set hash', async () => {
    expect((await request(app).get('/assets/css/missing.css')).status).toBe(404);
    expect((await request(app).get(`/assets/${hash}/css/missing.css`)).status).toBe(404);
  });
});
