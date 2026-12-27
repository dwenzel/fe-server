/**
 * Functional test for shared data: documents published under a name the example set lists
 * (`labels`), per locale and without, and the pages that show them.
 * The server under test runs with the example set (TEMPLATE_SET=examples/example-set).
 */
import request from 'supertest';
import { v4 as uuidv4 } from 'uuid';
import { describe, test, expect, beforeAll, afterAll } from '@jest/globals';
import { rootPage } from '../fixtures/test-pages.js';

const API_URL = process.env.API_URL || 'http://localhost:8080';
const API_KEY = process.env.API_KEY || 'test-api-key';

describe('Shared data', () => {
  const backend = (method, route) => request(API_URL)[method](`/api/v1/backend${route}`).set('X-Api-Key', API_KEY);
  const german = { id: uuidv4(), parent: rootPage.id, slug: `shared-de-${uuidv4()}`, name: 'Deutsch', locale: 'de-DE' };
  const english = { id: uuidv4(), parent: rootPage.id, slug: `shared-en-${uuidv4()}`, name: 'English', locale: 'en-US' };
  const footerNote = async page => {
    const response = await request(API_URL).get(`/${page.slug}`).set('Accept', 'text/html');
    expect(response.status).toBe(200);
    const match = response.text.match(/<span class="footer-note">([^<]*)<\/span>/);
    return match ? match[1] : null;
  };

  beforeAll(async () => {
    if ((await backend('get', `/pages/${rootPage.id}`)).status === 404) {
      expect((await backend('post', '/pages').send(rootPage)).status).toBe(201);
    }
    for (const page of [german, english]) {
      expect((await backend('post', '/pages').send(page)).status).toBe(201);
    }
  });

  afterAll(async () => {
    await backend('delete', '/shared/labels');
    await backend('delete', '/shared/labels?locale=de-DE');
    for (const page of [german, english]) {
      await backend('delete', `/pages/${page.id}`);
    }
  });

  test('a page shows the document of its locale, else the one without locale, else nothing', async () => {
    expect(await footerNote(german)).toBeNull();

    expect((await backend('put', '/shared/labels').send({ footerNote: 'All rights reserved' })).status).toBe(201);
    expect((await backend('put', '/shared/labels?locale=de-de').send({ footerNote: 'Alle Rechte vorbehalten' })).body)
      .toEqual({ name: 'labels', locale: 'de-DE' });

    expect(await footerNote(german)).toBe('Alle Rechte vorbehalten');
    expect(await footerNote(english)).toBe('All rights reserved');
  });

  test('a replaced document shows on the next request, without publishing the pages again', async () => {
    expect((await backend('put', '/shared/labels?locale=de-DE').send({ footerNote: 'Impressum' })).status).toBe(200);

    expect(await footerNote(german)).toBe('Impressum');
    expect((await backend('get', '/shared/labels?locale=de-DE')).body).toEqual({ footerNote: 'Impressum' });
  });

  test('stored documents are listed, removed ones are gone', async () => {
    expect((await backend('get', '/shared')).body).toEqual(expect.arrayContaining([{ name: 'labels' }, { name: 'labels', locale: 'de-DE' }]));

    expect((await backend('delete', '/shared/labels?locale=de-DE')).status).toBe(204);
    expect(await footerNote(german)).toBe('All rights reserved');
    expect((await backend('get', '/shared/labels?locale=de-DE')).status).toBe(404);
  });

  test('a name the set does not list is refused', async () => {
    const response = await backend('put', '/shared/navigation').send({});

    expect(response.status).toBe(400);
    expect(response.body.error).toBe('navigation is not shared data of the active template set; its shared names: labels, library');
  });
});
