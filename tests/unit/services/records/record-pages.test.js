/**
 * Tests for the declarations of record pages and the key of a record address
 */
import { describe, test, expect, jest } from '@jest/globals';
import { checkRecordPages, checkRecordTypes, recordPagesFrom, keyOf, MAX_RECORD_PART, RecordPages } from '../../../../src/services/records/record-pages.js';

const prefix = 'manifest entry "records"';

describe('Record pages', () => {
  describe('checks of the manifest entry', () => {
    test('accepts a complete declaration and one with endpoint and key only', () => {
      expect(checkRecordPages({
        'job-detail': { endpoint: 'jobs', key: 'id', list: 'data', query: 'lang=de', segment: 'job', match: 'last', separator: '-' },
        product: { endpoint: 'products', key: 'sku' }
      })).toEqual([]);
    });

    test('names the page type and the option of each problem', () => {
      expect(checkRecordPages({
        a: { key: 'id' },
        b: { endpoint: 'jobs' },
        c: { endpoint: 'Jobs!', key: '' },
        d: { endpoint: 'jobs', key: 'id', match: 'middle', separator: '', segment: 'a/b', list: 'data..x', query: '?a=1', pattern: '.*' }
      })).toEqual([
        `${prefix}: page type a lacks endpoint`,
        `${prefix}: page type b lacks key`,
        `${prefix}: page type c: endpoint must be the name of an endpoint (lowercase letters, digits and single hyphens)`,
        `${prefix}: page type c: key must be the name of a field`,
        `${prefix}: page type d has the unknown option "pattern"; known are endpoint, key, list, query, segment, match, separator`,
        `${prefix}: page type d: list must be a dot path, such as data or result.items`,
        `${prefix}: page type d: query must be a query string without "?"`,
        `${prefix}: page type d: segment must be a slug (letters, digits, hyphens and underscores)`,
        `${prefix}: page type d: match must be one of whole, last, first`,
        `${prefix}: page type d: separator must be a non-empty string`
      ]);
    });

    test('refuses an entry or a declaration that is not an object', () => {
      expect(checkRecordPages(['jobs'])).toEqual([`${prefix} must be an object keyed by page type`]);
      expect(checkRecordPages({ a: 'jobs' })).toEqual([`${prefix}: page type a must be an object with endpoint and key`]);
    });

    test('checks that the keys are page types of the set', () => {
      const types = { has: (kind, name) => kind === 'page' && name === 'job-detail' };
      expect(checkRecordTypes({ 'job-detail': {}, job: {} }, types)).toEqual([`${prefix}: job is not a page type of the set`]);
    });
  });

  describe('defaults', () => {
    test('match whole, separator "-", no segment, the answer as list', () => {
      expect(recordPagesFrom({ p: { endpoint: 'jobs', key: 'id' } }).get('p')).toEqual({
        type: 'p', endpoint: 'jobs', key: 'id', list: [], query: '', segment: null, match: 'whole', separator: '-'
      });
      expect(recordPagesFrom({ p: { endpoint: 'jobs', key: 'id', list: 'result.items' } }).get('p').list).toEqual(['result', 'items']);
    });
  });

  describe('the key of an address', () => {
    const declaration = options => recordPagesFrom({ p: { endpoint: 'jobs', key: 'id', ...options } }).get('p');

    test('the text after the last separator, below the declared segment', () => {
      expect(keyOf(declaration({ segment: 'job', match: 'last' }), ['job', 'energy-consultant-48229445'])).toBe('48229445');
    });

    test('the whole part without segment', () => {
      expect(keyOf(declaration({}), ['48229445'])).toBe('48229445');
    });

    test('the text before the first separator, and another separator', () => {
      expect(keyOf(declaration({ match: 'first' }), ['48229445-energy-consultant'])).toBe('48229445');
      expect(keyOf(declaration({ match: 'last', separator: '_' }), ['energy-consultant_7'])).toBe('7');
    });

    test('no key without the separator or with an empty key', () => {
      expect(keyOf(declaration({ match: 'last' }), ['consultant'])).toBeNull();
      expect(keyOf(declaration({ match: 'last' }), ['consultant-'])).toBeNull();
    });

    test('no key with a missing or different segment, or a deeper address', () => {
      const withSegment = declaration({ segment: 'job', match: 'last' });
      expect(keyOf(withSegment, ['energy-consultant-1'])).toBeNull();
      expect(keyOf(withSegment, ['position', 'energy-consultant-1'])).toBeNull();
      expect(keyOf(withSegment, ['job', 'energy-consultant-1', 'apply'])).toBeNull();
      expect(keyOf(declaration({}), ['1', '2'])).toBeNull();
    });

    test('no key for parts outside the limits', () => {
      expect(keyOf(declaration({}), ['a%20b'])).toBeNull();
      expect(keyOf(declaration({}), ['a;b'])).toBeNull();
      expect(keyOf(declaration({}), ['x'.repeat(MAX_RECORD_PART + 1)])).toBeNull();
      expect(keyOf(declaration({}), ['x'.repeat(MAX_RECORD_PART)])).toBe('x'.repeat(MAX_RECORD_PART));
      expect(keyOf(declaration({}), ['A.b_C-1'])).toBe('A.b_C-1');
    });
  });

  describe('lookup', () => {
    const jobs = { count: 3, data: [{ id: '48229445', title: 'Energy consultant' }, { id: 7, title: 'Seven' }, { title: 'No id' }] };
    const records = { 'job-detail': { endpoint: 'jobs', list: 'data', key: 'id', segment: 'job', match: 'last' } };
    const proxyOf = (answers) => {
      const proxy = {
        calls: [],
        has: name => name === 'jobs',
        answer: jest.fn(async (name, query, headers) => {
          proxy.calls.push({ name, query, headers });
          return typeof answers === 'function' ? answers() : answers;
        })
      };
      return proxy;
    };
    const ok = (value, fresh = 240000) => ({ status: 200, body: Buffer.from(JSON.stringify(value)), contentType: 'application/json', cache: 'HIT', fresh });
    const logger = () => ({ warn: jest.fn() });

    test('a known key gives the record with its key and the freshness of the answer', async () => {
      const proxy = proxyOf(ok(jobs));
      const pages = new RecordPages(records, { proxy });

      expect(await pages.find('job-detail', ['job', 'energy-consultant-48229445'], { 'accept-language': 'de', cookie: 'x=1' }))
        .toEqual({ record: { id: '48229445', title: 'Energy consultant', key: '48229445' }, fresh: 240000 });
      expect(proxy.calls).toEqual([{ name: 'jobs', query: '', headers: { accept: 'application/json', 'accept-language': 'de' } }]);
    });

    test('keys are compared as text, so a number in the source matches', async () => {
      const pages = new RecordPages(records, { proxy: proxyOf(ok(jobs)) });
      expect((await pages.find('job-detail', ['job', 'seven-7'])).record.title).toBe('Seven');
    });

    test('an unknown key, another type and an address without a key give null; the last two ask nothing', async () => {
      const proxy = proxyOf(ok(jobs));
      const pages = new RecordPages(records, { proxy });

      expect(await pages.find('job-detail', ['job', 'energy-consultant-1'])).toBeNull();
      expect(proxy.calls.length).toBe(1);
      expect(await pages.find('default', ['job', 'energy-consultant-48229445'])).toBeNull();
      expect(await pages.find('job-detail', ['job', 'consultant'])).toBeNull();
      expect(await pages.find('job-detail', ['job', 'a%20b-1'])).toBeNull();
      expect(proxy.calls.length).toBe(1);
    });

    test('the endpoint without a usable answer gives 502, or 504 after a timeout', async () => {
      expect(await new RecordPages(records, { proxy: proxyOf({ status: 504, error: 'late', cache: 'MISS', fresh: 0 }), logger: logger() })
        .find('job-detail', ['job', 'x-1'])).toEqual({ status: 504 });
      expect(await new RecordPages(records, { proxy: proxyOf({ status: 502, error: 'bad', cache: 'MISS', fresh: 0 }), logger: logger() })
        .find('job-detail', ['job', 'x-1'])).toEqual({ status: 502 });
      // A source that answers 404 with JSON is no usable answer either
      expect(await new RecordPages(records, { proxy: proxyOf({ ...ok({}), status: 404 }), logger: logger() })
        .find('job-detail', ['job', 'x-1'])).toEqual({ status: 502 });
    });

    test('an answer without the declared list gives 502 and is logged', async () => {
      const log = logger();
      const pages = new RecordPages(records, { proxy: proxyOf(ok({ items: [] })), logger: log });

      expect(await pages.find('job-detail', ['job', 'x-1'])).toEqual({ status: 502 });
      expect(log.warn).toHaveBeenCalledWith('Record pages of type job-detail: the answer of the endpoint jobs has no list at data');
    });

    test('an answer that is itself the list, without list', async () => {
      const pages = new RecordPages({ p: { endpoint: 'jobs', key: 'id' } }, { proxy: proxyOf(ok(jobs.data)) });
      expect((await pages.find('p', ['7'])).record.title).toBe('Seven');
    });

    test('one body is parsed once, and a new body again', async () => {
      const first = ok(jobs);
      let current = first;
      const pages = new RecordPages(records, { proxy: proxyOf(() => current) });
      const parse = jest.spyOn(JSON, 'parse');
      try {
        await pages.find('job-detail', ['job', 'a-48229445']);
        await pages.find('job-detail', ['job', 'b-7']);
        expect(parse).toHaveBeenCalledTimes(1);
        current = ok({ data: [{ id: '8', title: 'Eight' }] });
        expect((await pages.find('job-detail', ['job', 'c-8'])).record.title).toBe('Eight');
        expect(parse).toHaveBeenCalledTimes(2);
      } finally {
        parse.mockRestore();
      }
    });

    test('warns at activation for an endpoint the server does not configure; its addresses give null', async () => {
      const log = logger();
      const proxy = proxyOf(ok(jobs));
      const pages = new RecordPages({ ...records, product: { endpoint: 'products', key: 'sku' } }, { proxy, logger: log });

      expect(log.warn).toHaveBeenCalledWith('Record pages of type product: the endpoint products is not configured; their record addresses answer 404');
      expect(pages.has('product')).toBe(false);
      expect(pages.has('job-detail')).toBe(true);
      expect(await pages.find('product', ['1'])).toBeNull();
      expect(proxy.calls.length).toBe(0);
      // Without any endpoint
      const none = logger();
      new RecordPages(records, { logger: none });
      expect(none.warn).toHaveBeenCalledTimes(1);
    });
  });
});
