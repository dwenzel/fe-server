/**
 * Functional tests for activating the template set.
 *
 * The server under test runs with the example set (TEMPLATE_SET=examples/example-set) on the same
 * file system. The tests add type definitions to that set, activate it, and remove them again.
 */
import fs from 'fs';
import path from 'path';
import request from 'supertest';
import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import { parseSetFile } from '../../src/services/templates/set-files.js';

const API_URL = process.env.API_URL || 'http://localhost:8080';
const API_KEY = process.env.API_KEY || 'test-api-key';
const TYPES_DIRECTORY = path.join(process.cwd(), 'examples', 'example-set', 'types');

describe('Template set activation', () => {
  const added = [];

  /** Adds a file to the example set, removed after the test. */
  function addFile(relative, content) {
    const location = path.join(TYPES_DIRECTORY, '..', relative);
    fs.mkdirSync(path.dirname(location), { recursive: true });
    fs.writeFileSync(location, content);
    added.push(location);
  }

  /** Adds a type definition to the example set, removed after the test. */
  function addType(file, definition) {
    const location = path.join(TYPES_DIRECTORY, file);
    fs.writeFileSync(location, JSON.stringify(definition));
    added.push(location);
  }

  const activate = () => request(API_URL).post('/api/v1/backend/template-set/activate').set('X-Api-Key', API_KEY);

  afterEach(async () => {
    added.splice(0).forEach(location => fs.rmSync(location, { force: true }));
    await activate();
  });

  test('requires the API key', async () => {
    const response = await request(API_URL).post('/api/v1/backend/template-set/activate');

    expect(response.status).toBe(401);
  });

  test('activates the configured set and reports its name and version', async () => {
    const response = await activate();

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ name: 'example', version: '0.1.0' });
    expect(Array.isArray(response.body.incompatible)).toBe(true);
  });

  test('the version endpoint names the active set', async () => {
    const response = await request(API_URL).get('/api/v1/version');

    expect(response.status).toBe(200);
    expect(response.body.templateSet).toEqual({ name: 'example', version: '0.1.0' });
    expect(response.body.server).toBe('Fortlet');
  });

  test('activation lists stored items that are not valid against the new definitions, and activates anyway', async () => {
    const id = '7d0c6a52-3f7e-4b8e-9d42-6f1c2b9a5e01';
    addType('item-zz-quote.json', { name: 'quote', kind: 'item', template: '@demo-item', schema: { type: 'object', properties: { text: { type: 'string' } } } });
    expect((await activate()).status).toBe(200);
    const stored = await request(API_URL).post('/api/v1/backend/items').set('X-Api-Key', API_KEY)
      .send({ id, type: 'quote', name: 'Quote', data: { text: 'Said once' } });
    expect(stored.status).toBe(201);

    try {
      addType('item-zz-quote.json', {
        name: 'quote', kind: 'item', template: '@demo-item',
        schema: { type: 'object', required: ['author'], properties: { text: { type: 'string' }, author: { type: 'string' } } }
      });
      const response = await activate();

      expect(response.status).toBe(200);
      expect(response.body.incompatible).toEqual([
        { kind: 'item', id, type: 'quote', violations: [{ location: '/data/author', message: expect.any(String) }] }
      ]);
      expect((await request(API_URL).get('/api/v1/types/item/quote')).body.schema.required).toEqual(['author']);
      expect((await request(API_URL).get(`/api/v1/items/${id}`)).status).toBe(200);
    } finally {
      await request(API_URL).delete(`/api/v1/backend/items/${id}`).set('X-Api-Key', API_KEY);
    }
  });

  test('a new version of the set brings its type definitions into effect', async () => {
    expect((await request(API_URL).get('/api/v1/types/item/quote')).status).toBe(404);

    addType('item-zz-quote.json', { name: 'quote', kind: 'item', template: '@demo-item' });
    expect((await activate()).status).toBe(200);

    const response = await request(API_URL).get('/api/v1/types/item/quote');
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ name: 'quote', kind: 'item', template: '@demo-item' });
  });

  test('a set that is not valid is not activated; the active set stays and every problem is reported', async () => {
    addType('item-zz-quote.json', { name: 'quote', kind: 'item', template: '@demo-item' });
    expect((await activate()).status).toBe(200);

    addType('item-zz-broken.json', { name: 'broken', kind: 'item', template: '@missing' });
    addType('item-zz-unnamed.json', { kind: 'item' });
    const response = await activate();

    expect(response.status).toBe(422);
    expect(response.body.error).toBe('Template set not activated');
    expect(response.body.problems).toEqual([
      'type definition (unnamed) (item-zz-unnamed.json): name is required'
    ]);

    fs.rmSync(path.join(TYPES_DIRECTORY, 'item-zz-unnamed.json'));
    const second = await activate();
    expect(second.status).toBe(422);
    expect(second.body.problems).toEqual(['item type broken names the template @missing, which is not in the set']);

    // The set active before the failed attempts still applies
    expect((await request(API_URL).get('/api/v1/types/item/quote')).status).toBe(200);
    expect((await request(API_URL).get('/api/v1/types/item/broken')).status).toBe(404);
  });

  describe('the search section of the manifest', () => {
    const manifestFile = path.join(TYPES_DIRECTORY, '..', 'template-set.yaml');
    let original;

    const writeSearch = search => fs.writeFileSync(manifestFile, JSON.stringify({ ...parseSetFile(original, manifestFile), search }, null, 2));

    beforeEach(() => {
      original = fs.readFileSync(manifestFile, 'utf8');
    });

    afterEach(() => {
      fs.writeFileSync(manifestFile, original);
    });

    test('a valid search section is activated', async () => {
      writeSearch({ results: 'default', pages: { default: { fields: { description: 'summary' } } }, items: { text: { fields: { headline: 'text', text: 'text' } } } });

      expect((await activate()).status).toBe(200);
    });

    test('a search section that names an unknown field is not activated; the type and the field are named', async () => {
      writeSearch({ items: { text: { fields: { headline: 'title', body: 'text' } }, quote: { fields: { text: 'text' } } } });

      const response = await activate();

      expect(response.status).toBe(422);
      expect(response.body.problems).toEqual([
        'manifest entry "search": item type text defines no field body',
        'manifest entry "search": item type quote is not in the set'
      ]);
    });
  });

  test('requests served during activation are answered completely', async () => {
    const reads = Array.from({ length: 20 }, () => request(API_URL).get('/api/v1/types'));
    const [activation, ...responses] = await Promise.all([activate(), ...reads]);

    expect(activation.status).toBe(200);
    responses.forEach(response => {
      expect(response.status).toBe(200);
      expect(response.body.map(type => type.name)).toContain('news');
    });
  });

  describe('a template that fails to render', () => {
    const page = {
      id: '0b9f3a7e-5c21-4d8a-9e6f-2a1b3c4d5e6f',
      slug: 'render-failure',
      name: 'Render failure',
      slots: { main: [{ id: '1c8e2b6d-4a3f-4e9b-8d7c-6b5a4f3e2d1c', type: 'broken', data: {} }] }
    };
    const backend = (method, route) => request(API_URL)[method](`/api/v1/backend${route}`).set('X-Api-Key', API_KEY);

    afterEach(async () => {
      await backend('delete', `/pages/${page.id}`);
    });

    test('answers with status 500 and an error page that does not disclose internal details', async () => {
      addFile('templates/components/items/zz-broken.hbs', '<div>{{render "@not-in-the-set"}}</div>');
      addType('item-zz-broken.json', { name: 'broken', kind: 'item', template: '@zz-broken' });
      expect((await activate()).status).toBe(200);
      expect((await backend('post', '/pages').send(page)).status).toBe(201);

      const html = await request(API_URL).get(`/api/v1/pages/${page.id}`).set('Accept', 'text/html');
      expect(html.status).toBe(500);
      expect(html.type).toMatch(/html/);
      // The error template of the set answers: it shows the status, not the cause
      expect(html.text).toContain('<h1>500</h1>');
      expect(html.text).not.toContain('not-in-the-set');
      expect(html.text).not.toMatch(/\bat [A-Za-z.]+ \(/);

      const item = await request(API_URL).get(`/api/v1/items/${page.slots.main[0].id}`).set('Accept', 'text/html');
      expect(item.status).toBe(500);
      expect(item.type).toMatch(/html/);

      const json = await request(API_URL).get(`/api/v1/pages/${page.id}`).set('Accept', 'application/json');
      expect(json.status).toBe(200);
    });
  });
});
