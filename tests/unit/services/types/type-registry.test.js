/**
 * Unit tests for the type registry
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import { TypeRegistry, TypeDefinitionError } from '../../../../src/services/types/type-registry.js';

const pageDefault = { name: 'default', kind: 'page', schema: { type: 'object' } };
const teaser = {
  name: 'teaser',
  kind: 'item',
  schema: {
    type: 'object',
    required: ['headline'],
    properties: {
      headline: { type: 'string' },
      link: {
        type: 'object',
        required: ['href'],
        properties: { href: { type: 'string' }, label: { type: 'string' } }
      },
      tags: { type: 'array', items: { type: 'string' } }
    }
  },
  template: 'items/teaser'
};
const twoColumns = { name: 'two-columns', kind: 'item', slots: { left: {}, right: {} } };

const news = {
  name: 'news',
  kind: 'item',
  schema: { type: 'object', required: ['title', 'date'], properties: { title: { type: 'string' }, date: { type: 'string', format: 'date' } } },
  slots: { body: {} },
  delivery: 'template',
  template: 'items/news'
};
const newsPress = {
  name: 'news-press',
  kind: 'item',
  base: 'news',
  schema: { type: 'object', required: ['contact'], properties: { contact: { type: 'string' } } }
};
const newsEvent = {
  name: 'news-event',
  kind: 'item',
  base: 'news',
  schema: { type: 'object', properties: { location: { type: 'string' } } },
  template: 'items/news-event'
};

const problemsOf = (definitions) => {
  try {
    new TypeRegistry(definitions);
  } catch (error) {
    expect(error).toBeInstanceOf(TypeDefinitionError);
    return error.problems;
  }
  throw new Error('expected the definitions to be rejected');
};

describe('TypeRegistry', () => {
  describe('loading a set of definitions', () => {
    test('accepts a valid set and lists every definition', () => {
      const registry = new TypeRegistry([pageDefault, teaser, twoColumns]);

      expect(registry.list()).toEqual([
        { name: 'teaser', kind: 'item', base: null, slots: {}, delivery: 'template', template: 'items/teaser' },
        { name: 'two-columns', kind: 'item', base: null, slots: { left: {}, right: {} }, delivery: 'template', template: null },
        { name: 'default', kind: 'page', base: null, slots: {}, delivery: 'template', template: null }
      ]);
      expect(registry.has('item', 'teaser')).toBe(true);
      expect(registry.has('page', 'teaser')).toBe(false);
    });

    test('allows the same name for a page type and an item type', () => {
      const registry = new TypeRegistry([pageDefault, { name: 'default', kind: 'item' }]);

      expect(registry.has('page', 'default')).toBe(true);
      expect(registry.has('item', 'default')).toBe(true);
    });

    test('rejects the whole set when a definition has an invalid schema', () => {
      const problems = problemsOf([pageDefault, { name: 'broken', kind: 'item', schema: { type: 'no-such-type' } }]);

      expect(problems).toHaveLength(1);
      expect(problems[0].definition).toBe('broken');
      expect(problems[0].message).toMatch(/invalid schema/);
    });

    test('rejects a definition without name or kind and names the problems', () => {
      const problems = problemsOf([{ kind: 'item' }, { name: 'nameless-kind' }]);

      expect(problems.map(p => p.message)).toEqual([
        'name is required',
        'kind must be one of: page, item'
      ]);
    });

    test('rejects the whole set on a duplicate name of the same kind', () => {
      const problems = problemsOf([teaser, { ...teaser, template: 'other' }]);

      expect(problems).toEqual([{ definition: 'teaser', message: 'duplicate item type name "teaser"' }]);
    });

    test('rejects malformed slots, delivery mode and a page type delivered as data', () => {
      const problems = problemsOf([
        { name: 'a', kind: 'item', slots: ['left'] },
        { name: 'b', kind: 'item', delivery: 'html' },
        { name: 'c', kind: 'page', delivery: 'data' }
      ]);

      expect(problems.map(p => `${p.definition}: ${p.message}`)).toEqual([
        'a: slots must be an object with one object per slot name',
        'b: delivery must be one of: template, data',
        'c: page types are delivered by template'
      ]);
    });
  });

  describe('loading from a directory', () => {
    let directory;

    beforeEach(() => {
      directory = fs.mkdtempSync(path.join(os.tmpdir(), 'types-'));
    });

    afterEach(() => {
      fs.rmSync(directory, { recursive: true, force: true });
    });

    test('loads every JSON file of the directory', () => {
      fs.writeFileSync(path.join(directory, 'default.json'), JSON.stringify(pageDefault));
      fs.writeFileSync(path.join(directory, 'teaser.json'), JSON.stringify(teaser));
      fs.writeFileSync(path.join(directory, 'README.md'), 'not a definition');

      const registry = TypeRegistry.fromDirectory(directory);

      expect(registry.list().map(type => `${type.kind}:${type.name}`)).toEqual(['item:teaser', 'page:default']);
    });

    test('names the file of a definition that cannot be parsed', () => {
      fs.writeFileSync(path.join(directory, 'broken.json'), '{ "name": ');

      expect(() => TypeRegistry.fromDirectory(directory)).toThrow(/broken\.json: cannot be read/);
    });

    test('names the file of an invalid definition', () => {
      fs.writeFileSync(path.join(directory, 'one.json'), JSON.stringify(teaser));
      fs.writeFileSync(path.join(directory, 'two.json'), JSON.stringify(teaser));

      expect(() => TypeRegistry.fromDirectory(directory)).toThrow(/teaser \(two\.json\): duplicate item type name/);
    });

    test('rejects a directory that does not exist', () => {
      expect(() => TypeRegistry.fromDirectory(path.join(directory, 'missing'))).toThrow(/directory does not exist/);
    });
  });

  describe('validating content', () => {
    let registry;

    beforeEach(() => {
      registry = new TypeRegistry([pageDefault, teaser]);
    });

    test('accepts nested objects and arrays that are valid against the schema', () => {
      const data = { headline: 'Hello', link: { href: '/about', label: 'About' }, tags: ['a', 'b'] };

      expect(registry.validate('item', 'teaser', data)).toEqual({ valid: true, violations: [] });
    });

    test('lists a missing property with its location', () => {
      const result = registry.validate('item', 'teaser', { link: { label: 'About' } });

      expect(result.valid).toBe(false);
      expect(result.violations).toEqual(expect.arrayContaining([
        { location: '/headline', message: "must have required property 'headline'" },
        { location: '/link/href', message: "must have required property 'href'" }
      ]));
    });

    test('names an undefined type', () => {
      expect(registry.validate('item', 'unknown', {})).toEqual({
        valid: false,
        violations: [{ location: '/type', message: 'undefined item type "unknown"' }]
      });
    });

    test('compiles each schema once at load', () => {
      const first = registry.get('item', 'teaser').validate;
      registry.validate('item', 'teaser', { headline: 'x' });

      expect(registry.get('item', 'teaser').validate).toBe(first);
    });
  });

  describe('derived types', () => {
    let registry;

    beforeEach(() => {
      registry = new TypeRegistry([newsPress, news, newsEvent]);
    });

    test('accepts data that satisfies the base schema and the derived schema', () => {
      const data = { title: 'Press release', date: '2026-12-19', contact: 'press office' };

      expect(registry.validate('item', 'news-press', data).valid).toBe(true);
    });

    test('rejects data that lacks a property the base schema requires', () => {
      const result = registry.validate('item', 'news-press', { title: 'Press release', contact: 'press office' });

      expect(result.valid).toBe(false);
      expect(result.violations).toContainEqual({ location: '/date', message: "must have required property 'date'" });
    });

    test('rejects data that lacks a property the derived schema requires', () => {
      const result = registry.validate('item', 'news-press', { title: 'Press release', date: '2026-12-19' });

      expect(result.violations).toContainEqual({ location: '/contact', message: "must have required property 'contact'" });
    });

    test('inherits slots, delivery mode and template unless it states its own', () => {
      expect(registry.get('item', 'news-press')).toMatchObject({
        base: 'news', slots: { body: {} }, delivery: 'template', template: 'items/news'
      });
      expect(registry.get('item', 'news-event').template).toBe('items/news-event');
    });

    test('states the base of each derived type in the list', () => {
      const bases = Object.fromEntries(registry.list().map(type => [type.name, type.base]));

      expect(bases).toEqual({ 'news': null, 'news-event': 'news', 'news-press': 'news' });
    });

    test('knows which types derive from a base', () => {
      expect(registry.isA('item', 'news-press', 'news')).toBe(true);
      expect(registry.isA('item', 'news', 'news')).toBe(true);
      expect(registry.isA('item', 'news', 'news-press')).toBe(false);
    });

    test('rejects an unknown base', () => {
      expect(problemsOf([{ name: 'orphan', kind: 'item', base: 'missing' }]))
        .toEqual([{ definition: 'orphan', message: 'base "missing" does not exist' }]);
    });

    test('rejects a base of the other kind', () => {
      expect(problemsOf([pageDefault, { name: 'derived', kind: 'item', base: 'default' }]))
        .toEqual([{ definition: 'derived', message: 'base "default" is not of kind item' }]);
    });

    test('rejects a cycle and names every definition in it', () => {
      const problems = problemsOf([
        { name: 'a', kind: 'item', base: 'b' },
        { name: 'b', kind: 'item', base: 'a' }
      ]);

      expect(problems).toEqual([
        { definition: 'a', message: 'base types form a cycle' },
        { definition: 'b', message: 'base types form a cycle' }
      ]);
    });

    test('rejects a definition derived from itself', () => {
      expect(problemsOf([{ name: 'self', kind: 'item', base: 'self' }]))
        .toEqual([{ definition: 'self', message: 'base types form a cycle' }]);
    });
  });
});
