/**
 * Unit tests for the search section of the manifest
 */
import { describe, test, expect } from '@jest/globals';
import { checkSearchSection, checkSearchTypes, definesField } from '../../../../src/services/search/search-section.js';
import { TypeRegistry } from '../../../../src/services/types/type-registry.js';

const types = new TypeRegistry([
  { name: 'article', kind: 'page', schema: { type: 'object', properties: { teaser: { type: 'string' }, date: { type: 'string' }, category: { type: 'string' } } } },
  { name: 'search-results', kind: 'page' },
  { name: 'text', kind: 'item', schema: { type: 'object', properties: { headline: { type: 'string' }, bodytext: { type: 'string' } } } },
  {
    name: 'download',
    kind: 'item',
    schema: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        files: { type: 'array', items: { type: 'object', properties: { file: { type: 'string' }, label: { type: 'string' } } } }
      }
    }
  },
  { name: 'press-release', kind: 'item', base: 'text', schema: { type: 'object', properties: { date: { type: 'string' } } } }
]);

const valid = {
  results: 'search-results',
  filters: ['category'],
  pages: {
    article: { fields: { teaser: 'summary', date: 'date', category: 'category' }, returned: ['date'] }
  },
  items: {
    text: { fields: { headline: 'text', bodytext: 'text' } },
    download: { fields: { title: 'title', 'files.label': 'text' }, files: ['files.file'] },
    'press-release': { fields: { headline: 'title', bodytext: 'text', date: 'date' } }
  }
};

describe('Search section of the manifest', () => {
  test('accepts a valid section', () => {
    expect(checkSearchSection(valid)).toEqual([]);
    expect(checkSearchTypes(valid, types)).toEqual([]);
  });

  test('reports an unknown type, naming its kind and name', () => {
    const section = { items: { teaser: { fields: { headline: 'title' } } }, pages: { blog: { fields: { teaser: 'summary' } } } };
    expect(checkSearchSection(section)).toEqual([]);
    expect(checkSearchTypes(section, types)).toEqual([
      'manifest entry "search": page type blog is not in the set',
      'manifest entry "search": item type teaser is not in the set'
    ]);
  });

  test('a type of the other kind does not count', () => {
    const section = { pages: { text: { fields: { headline: 'title' } } } };
    expect(checkSearchTypes(section, types)).toEqual(['manifest entry "search": page type text is not in the set']);
  });

  test('reports an unknown field, naming the type and the field', () => {
    const section = {
      items: { text: { fields: { body: 'text' }, returned: ['headline', 'author'], files: ['files.document'] } }
    };
    expect(checkSearchTypes(section, types)).toEqual([
      'manifest entry "search": item type text defines no field body',
      'manifest entry "search": item type text defines no field author',
      'manifest entry "search": item type text defines no field files.document'
    ]);
  });

  test('reports a results type that is not a page type', () => {
    expect(checkSearchTypes({ results: 'text', items: { text: { fields: { headline: 'title' } } } }, types))
      .toEqual(['manifest entry "search": the results type text is not a page type of the set']);
  });

  test('reports an unknown index field and lists the known ones', () => {
    const section = { filters: ['category'], items: { text: { fields: { headline: 'heading' } } } };
    expect(checkSearchSection(section)).toEqual([
      'manifest entry "search": item type text: field headline fills the unknown index field "heading"; known are title, text, summary, date, image, category'
    ]);
  });

  test('several fields may fill text, the other index fields only one each', () => {
    expect(checkSearchSection({ items: { text: { fields: { headline: 'text', bodytext: 'text' } } } })).toEqual([]);
    expect(checkSearchSection({ items: { text: { fields: { headline: 'title', bodytext: 'title' } } } })).toEqual([
      'manifest entry "search": item type text: the index field title is filled by both headline and bodytext'
    ]);
  });

  test('reports problems of shape and every one of them', () => {
    expect(checkSearchSection('all')).toEqual(['manifest entry "search" must be an object']);
    expect(checkSearchSection({})).toEqual(['manifest entry "search" names no page or item type']);
    expect(checkSearchSection({
      result: 'x',
      results: '',
      filters: ['Category', 'type', 'year', 'year'],
      pages: [],
      items: { text: { fields: {}, returned: 'headline', files: ['a..b'], boost: 2 }, news: 'all' }
    })).toEqual([
      'manifest entry "search" has the unknown key "result"; known are results, filters, pages, items',
      'manifest entry "search": results must name a page type',
      'manifest entry "search": the filter name "Category" must start with a lower case letter and hold only letters and digits',
      'manifest entry "search": the filter name "type" is reserved',
      'manifest entry "search": the filter "year" is named twice',
      'manifest entry "search": pages must be an object of type names and declarations',
      'manifest entry "search": item type text has the unknown key "boost"; known are fields, returned, files',
      'manifest entry "search": item type text: fields must map at least one field path to an index field',
      'manifest entry "search": item type text: returned must be a list of field paths',
      'manifest entry "search": item type text: files: "a..b" is not a field path',
      'manifest entry "search": item type news must be an object with fields'
    ]);
  });
});

describe('Field paths of a type', () => {
  const schemas = name => types.get('item', name).schemas;

  test('follows nested properties and lists', () => {
    expect(definesField(schemas('download'), 'files.file')).toBe(true);
    expect(definesField(schemas('download'), 'files.size')).toBe(false);
  });

  test('takes the fields of base types', () => {
    expect(definesField(schemas('press-release'), 'bodytext')).toBe(true);
    expect(definesField(schemas('press-release'), 'date')).toBe(true);
  });

  test('a level without declared properties is open', () => {
    expect(definesField(types.get('page', 'search-results').schemas, 'anything.below')).toBe(true);
    expect(definesField([{ type: 'object', properties: { meta: { type: 'object' } } }], 'meta.author')).toBe(true);
  });

  test('follows combinations of schemas', () => {
    const combined = [{ allOf: [{ properties: { a: { type: 'string' } } }, { properties: { b: { anyOf: [{ properties: { c: {} } }] } } }] }];
    expect(definesField(combined, 'a')).toBe(true);
    expect(definesField(combined, 'b.c')).toBe(true);
    expect(definesField(combined, 'b.d')).toBe(false);
  });
});
