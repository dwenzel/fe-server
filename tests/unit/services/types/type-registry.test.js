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

    test('loads definitions in YAML and JSON side by side', () => {
      fs.writeFileSync(path.join(directory, 'default.yaml'), 'name: default\nkind: page\n');
      fs.writeFileSync(path.join(directory, 'teaser.yml'), [
        '# a teaser item',
        'name: teaser',
        'kind: item',
        'schema:',
        '  type: object',
        '  properties:',
        '    title: { type: string }'
      ].join('\n'));
      fs.writeFileSync(path.join(directory, 'text.json'), JSON.stringify({ name: 'text', kind: 'item' }));

      const registry = TypeRegistry.fromDirectory(directory);

      expect(registry.list().map(type => `${type.kind}:${type.name}`)).toEqual(['item:teaser', 'item:text', 'page:default']);
    });

    test('a definition in YAML equals the same definition in JSON', () => {
      fs.writeFileSync(path.join(directory, 'teaser.json'), JSON.stringify(teaser));
      const fromJson = TypeRegistry.fromDirectory(directory).list();
      fs.rmSync(path.join(directory, 'teaser.json'));
      fs.writeFileSync(path.join(directory, 'teaser.yaml'), JSON.stringify(teaser, null, 2));

      expect(TypeRegistry.fromDirectory(directory).list()).toEqual(fromJson);
    });

    test('a name in two formats names both files', () => {
      fs.writeFileSync(path.join(directory, 'teaser.json'), JSON.stringify(teaser));
      fs.writeFileSync(path.join(directory, 'teaser.yaml'), 'name: teaser\nkind: item\n');

      expect(() => TypeRegistry.fromDirectory(directory)).toThrow(/teaser\.json and teaser\.yaml define the same thing/);
    });

    test('names the file, line and column of a YAML syntax error', () => {
      fs.writeFileSync(path.join(directory, 'broken.yaml'), 'name: broken\nkind: [item\n');

      expect(() => TypeRegistry.fromDirectory(directory)).toThrow(/broken\.yaml: cannot be read: .*\(line \d+, column \d+\)/);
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

  describe('selection bindings', () => {
    const list = {
      name: 'teaser-list',
      kind: 'item',
      schema: { type: 'object', properties: { entries: { $ref: 'selection' }, title: { type: 'string' } } },
      selections: { entries: { key: 'records', entryBase: 'data.teaser', entryData: { url: 'path', 'kicker.docType': 'data.teaser.docType' } } }
    };

    test('loads a binding of a selection property', () => {
      const registry = new TypeRegistry([list]);

      expect(registry.get('item', 'teaser-list').selectionBindings).toEqual(list.selections);
    });

    test('accepts every allowed path and the forms list and one', () => {
      expect(() => new TypeRegistry([{
        ...list,
        selections: {
          entries: {
            as: 'one',
            entryData: { a: 'id', b: 'type', c: 'path', d: 'data', e: 'data.x.y', f: 'metadata', g: 'metadata.title' }
          }
        }
      }])).not.toThrow();
      expect(() => new TypeRegistry([{ ...list, selections: { entries: { as: 'list' } } }])).not.toThrow();
    });

    test('rejects a binding of a property that is no selection', () => {
      expect(problemsOf([{ ...list, selections: { title: {} } }]))
        .toEqual([{ definition: 'teaser-list', message: 'selection title: the schema does not declare title as a selection' }]);
    });

    test.each([
      [{ as: 'first' }, 'selection entries: as must be one of: list, one'],
      [{ key: '' }, 'selection entries: key must be a non-empty string'],
      [{ key: 3 }, 'selection entries: key must be a non-empty string'],
      [{ entryBase: 'slots.main' }, 'selection entries: entryBase must be id, type, path, or data or metadata followed by property names'],
      [{ entryData: { a: 'slots.main' } }, 'selection entries: entryData a: path must be id, type, path, or data or metadata followed by property names'],
      [{ entryData: { a: 3 } }, 'selection entries: entryData a: path must be id, type, path, or data or metadata followed by property names'],
      [{ entryData: { '': 'id' } }, 'selection entries: entryData key "" must be property names separated by dots'],
      [{ entryData: { 'a..b': 'id' } }, 'selection entries: entryData key "a..b" must be property names separated by dots'],
      [{ entryData: { '__proto__.x': 'id' } }, 'selection entries: entryData key "__proto__.x" must be property names separated by dots'],
      [{ entryData: ['id'] }, 'selection entries: entryData must be an object of entry keys and paths']
    ])('rejects the binding %j', (binding, message) => {
      expect(problemsOf([{ ...list, selections: { entries: binding } }]))
        .toEqual([{ definition: 'teaser-list', message }]);
    });

    test('rejects selections that are not an object of objects', () => {
      expect(problemsOf([{ ...list, selections: { entries: 'records' } }]))
        .toEqual([{ definition: 'teaser-list', message: 'selections must be an object with one object per selection property' }]);
      expect(problemsOf([{ ...list, selections: [] }]))
        .toEqual([{ definition: 'teaser-list', message: 'selections must be an object with one object per selection property' }]);
    });

    test('accepts a binding of a selection property declared by the base type', () => {
      const derived = { name: 'event-list', kind: 'item', base: 'teaser-list', selections: { entries: { key: 'events' } } };
      const registry = new TypeRegistry([list, derived]);

      expect(registry.get('item', 'event-list').selectionBindings).toEqual({ entries: { key: 'events' } });
    });

    test('a derived type without bindings inherits those of its base', () => {
      const registry = new TypeRegistry([list, { name: 'press-list', kind: 'item', base: 'teaser-list' }]);

      expect(registry.get('item', 'press-list').selectionBindings).toEqual(list.selections);
    });

    test('a type without bindings has none', () => {
      expect(new TypeRegistry([teaser]).get('item', 'teaser').selectionBindings).toEqual({});
    });
  });
});
