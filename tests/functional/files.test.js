/**
 * Functional tests for managed files: upload by digest, the question which files are missing,
 * refusal of documents naming files the server does not hold, and delivery under
 * /files/<digest>/<name>. The server under test runs with the example set; each run uploads
 * content of its own, so files kept from an earlier run do not count.
 */
import { createHash } from 'node:crypto';
import request from 'supertest';
import { v4 as uuidv4 } from 'uuid';
import { describe, test, expect, beforeAll, afterAll } from '@jest/globals';
import { rootPage } from '../fixtures/test-pages.js';

const API_URL = process.env.API_URL || 'http://localhost:8080';
const API_KEY = process.env.API_KEY || 'test-api-key';

const digestOf = content => createHash('sha256').update(content).digest('hex');

describe('Managed files', () => {
  const backend = (method, route) => request(API_URL)[method](`/api/v1/backend${route}`).set('X-Api-Key', API_KEY);
  const upload = (content, type = 'image/png') => backend('put', `/files/${digestOf(content)}`).set('Content-Type', type).send(Buffer.from(content));
  const run = uuidv4();
  const picture = `picture ${run}`;
  const report = `report ${run}`;
  const page = {
    id: uuidv4(),
    parent: rootPage.id,
    slug: `files-${run}`,
    type: 'default',
    data: { description: `/files/${digestOf(picture)}/picture.png` },
    slots: { main: [{ id: uuidv4(), type: 'text', data: { headline: 'Report', text: `<p>See <a href="/files/${digestOf(report)}/report.pdf">the report</a>.</p>` } }] }
  };
  const item = { id: uuidv4(), type: 'text', data: { text: `/files/${digestOf(report)}/annual report.pdf` } };

  beforeAll(async () => {
    if ((await backend('get', `/pages/${rootPage.id}`)).status === 404) {
      expect((await backend('post', '/pages').send(rootPage)).status).toBe(201);
    }
  });

  afterAll(async () => {
    await backend('delete', `/pages/${page.id}`);
    await backend('delete', `/items/${item.id}`);
    await backend('delete', '/shared/labels');
  });

  test('a document naming files the server does not hold is refused, naming each of them', async () => {
    expect((await upload(picture)).status).toBe(201);

    const refused = await backend('post', '/pages').send(page);

    expect(refused.status).toBe(400);
    expect(refused.body.violations).toEqual([
      expect.objectContaining({ location: '/slots/main/0/data/text', message: expect.stringContaining(`file ${digestOf(report)} is not held`) })
    ]);
    expect((await backend('post', '/items').send(item)).status).toBe(400);
    const shared = await backend('put', '/shared/labels').send({ logo: `/files/${digestOf(report)}/logo.png` });
    expect(shared.status).toBe(400);
    expect(shared.body.violations).toEqual([{ location: '/logo', message: expect.stringContaining(digestOf(report)) }]);
  });

  test('the source asks which files are missing, uploads them and then publishes', async () => {
    const asked = await backend('post', '/files/missing').send({ digests: [digestOf(picture), digestOf(report)] });
    expect(asked.status).toBe(200);
    expect(asked.body.missing).toEqual([digestOf(report)]);

    expect((await upload(report, 'application/pdf')).status).toBe(201);
    expect((await upload(report, 'application/pdf')).status).toBe(200);
    expect((await backend('head', `/files/${digestOf(report)}`)).status).toBe(200);

    expect((await backend('post', '/pages').send(page)).status).toBe(201);
    expect((await backend('post', '/items').send(item)).status).toBe(201);
  });

  test('an upload whose content does not match its digest or whose type is not allowed is refused', async () => {
    const wrong = await backend('put', `/files/${digestOf('expected')}`).set('Content-Type', 'image/png').send(Buffer.from(`other ${run}`));
    expect(wrong.status).toBe(400);
    expect((await upload(`page ${run}`, 'text/html')).status).toBe(415);
    expect((await request(API_URL).put(`/api/v1/backend/files/${digestOf(picture)}`).set('Content-Type', 'image/png').send(Buffer.from(picture))).status).toBe(401);
  });

  test('a stored file is delivered with its media type, to be kept by clients', async () => {
    const response = await request(API_URL).get(`/files/${digestOf(report)}/report.pdf`);

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toBe('application/pdf');
    expect(response.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    expect(response.headers.etag).toBe(`"${digestOf(report)}"`);
    expect(Buffer.from(response.body).toString()).toBe(report);
    expect((await request(API_URL).get(`/files/${digestOf(`never ${run}`)}/x.pdf`)).status).toBe(404);
  });

  test('a part of a file is delivered on request', async () => {
    const response = await request(API_URL).get(`/files/${digestOf(report)}/report.pdf`).set('Range', 'bytes=0-5');

    expect(response.status).toBe(206);
    expect(response.headers['content-range']).toBe(`bytes 0-5/${report.length}`);
    expect(Buffer.from(response.body).toString()).toBe(report.slice(0, 6));
  });
});
