/**
 * Functional tests for the type definition endpoints.
 * Uses the definitions of the example set, examples/example-set/types.
 */
import fs from 'fs';
import path from 'path';
import request from 'supertest';
import * as YAML from 'js-yaml';
import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import { describe, test, expect, beforeAll } from '@jest/globals';

const API_URL = process.env.API_URL || 'http://localhost:8080';
const API_KEY = process.env.API_KEY || 'test-api-key';

describe('Type definitions', () => {
  let validateSummaryList;
  let validateDefinition;

  beforeAll(() => {
    const spec = YAML.load(fs.readFileSync(path.join(process.cwd(), 'spec/feServerAPI.yaml'), 'utf8'));
    const ajv = new Ajv({ strict: false, allErrors: true });
    addFormats(ajv);
    // Resolve the component references of the OpenAPI document
    ajv.addSchema({ components: spec.components }, 'openapi');
    validateSummaryList = ajv.compile({ type: 'array', items: { $ref: 'openapi#/components/schemas/TypeSummary' } });
    validateDefinition = ajv.compile({ $ref: 'openapi#/components/schemas/TypeDefinition' });
  });

  test('lists every definition with name, kind, slots and delivery mode', async () => {
    const response = await request(API_URL).get('/api/v1/types');

    expect(response.status).toBe(200);
    expect(validateSummaryList(response.body)).toBe(true);
    const names = response.body.map(type => `${type.kind}:${type.name}`);
    expect(names).toEqual(expect.arrayContaining([
      'page:default', 'page:list',
      'item:dynamic', 'item:list', 'item:news', 'item:news-press', 'item:project', 'item:event'
    ]));
    const list = response.body.find(type => type.kind === 'item' && type.name === 'list');
    expect(list).toMatchObject({ slots: { entries: { as: 'list' } }, delivery: 'template', template: '@demo-list' });
  });

  test('states the base of a derived type in the list', async () => {
    const response = await request(API_URL).get('/api/v1/types');

    const derived = response.body.find(type => type.kind === 'item' && type.name === 'news-press');
    expect(derived).toMatchObject({ base: 'news', template: '@demo-item' });
    const base = response.body.find(type => type.kind === 'item' && type.name === 'news');
    expect(base.base).toBeNull();
  });

  test('lists the definitions of one kind', async () => {
    const response = await request(API_URL).get('/api/v1/types?kind=page');

    expect(response.status).toBe(200);
    expect(response.body.every(type => type.kind === 'page')).toBe(true);
  });

  test('rejects an unknown kind in the list', async () => {
    const response = await request(API_URL).get('/api/v1/types?kind=record');

    expect(response.status).toBe(400);
  });

  test('returns a single definition including its schema', async () => {
    const response = await request(API_URL).get('/api/v1/types/item/news');

    expect(response.status).toBe(200);
    expect(validateDefinition(response.body)).toBe(true);
    expect(response.body.schema.properties.date).toEqual({ type: 'string', format: 'date' });
  });

  test('answers 404 for a definition that does not exist', async () => {
    const unknownName = await request(API_URL).get('/api/v1/types/item/no-such-type');
    const unknownKind = await request(API_URL).get('/api/v1/types/record/news');

    expect(unknownName.status).toBe(404);
    expect(unknownKind.status).toBe(404);
  });

  test('offers content sources no way to write a definition', async () => {
    const definition = { name: 'injected', kind: 'item', schema: { type: 'object' } };

    for (const [method, url] of [
      ['post', '/api/v1/types'],
      ['put', '/api/v1/types/item/injected'],
      ['post', '/api/v1/backend/types'],
      ['put', '/api/v1/backend/types/item/injected']
    ]) {
      const response = await request(API_URL)[method](url).set('X-Api-Key', API_KEY).send(definition);
      expect([404, 405]).toContain(response.status);
    }

    const check = await request(API_URL).get('/api/v1/types/item/injected');
    expect(check.status).toBe(404);
  });
});
