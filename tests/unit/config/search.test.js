/**
 * Unit tests for the search settings
 */
import { describe, test, expect } from '@jest/globals';
import { searchFrom, describeSearch, SearchConfigurationError } from '../../../src/config/search.js';

describe('Search settings', () => {
  test('defaults: off, 2 s timeout, 200 characters, 50 hits, batches of 50', () => {
    expect(searchFrom({})).toEqual({ engine: 'off', timeout: 2000, maxQueryLength: 200, maxPageSize: 50, batchSize: 50 });
    expect(searchFrom({ SEARCH_ENGINE: ' ', SEARCH_TIMEOUT: '' }).engine).toBe('off');
  });

  test('reads each setting', () => {
    const settings = searchFrom({
      SEARCH_ENGINE: ' sqlite ',
      SEARCH_TIMEOUT: '500',
      SEARCH_MAX_QUERY_LENGTH: '100',
      SEARCH_MAX_PAGE_SIZE: '20',
      SEARCH_BATCH_SIZE: '10'
    });
    expect(settings).toEqual({ engine: 'sqlite', timeout: 500, maxQueryLength: 100, maxPageSize: 20, batchSize: 10 });
  });

  test('solr needs its address and takes optional credentials', () => {
    expect(searchFrom({ SEARCH_ENGINE: 'solr', SEARCH_SOLR_URL: 'http://solr:8983/solr/fortlet/' }).solr)
      .toEqual({ url: 'http://solr:8983/solr/fortlet', credentials: undefined });
    expect(searchFrom({ SEARCH_ENGINE: 'solr', SEARCH_SOLR_URL: 'https://search.example/solr/site', SEARCH_SOLR_USER: 'fortlet', SEARCH_SOLR_PASSWORD: 's3cret' }).solr)
      .toEqual({ url: 'https://search.example/solr/site', credentials: { user: 'fortlet', password: 's3cret' } });
  });

  test('refuses an unknown engine and names the setting', () => {
    expect(() => searchFrom({ SEARCH_ENGINE: 'elastic' })).toThrow(SearchConfigurationError);
    expect(() => searchFrom({ SEARCH_ENGINE: 'elastic' })).toThrow('SEARCH_ENGINE: unknown engine "elastic"; use one of off, solr, sqlite');
  });

  test('refuses a missing or unusable Solr address', () => {
    expect(() => searchFrom({ SEARCH_ENGINE: 'solr' })).toThrow('SEARCH_SOLR_URL: is required for the engine solr');
    expect(() => searchFrom({ SEARCH_ENGINE: 'solr', SEARCH_SOLR_URL: 'solr:8983' })).toThrow('SEARCH_SOLR_URL: must use http or https');
    expect(() => searchFrom({ SEARCH_ENGINE: 'solr', SEARCH_SOLR_URL: '/solr/core' })).toThrow('SEARCH_SOLR_URL: is not an absolute address');
    expect(() => searchFrom({ SEARCH_ENGINE: 'solr', SEARCH_SOLR_URL: 'http://u:p@solr/solr/core' })).toThrow('SEARCH_SOLR_URL: must not contain credentials');
    expect(() => searchFrom({ SEARCH_ENGINE: 'solr', SEARCH_SOLR_URL: 'http://solr/solr/core?wt=json' })).toThrow('SEARCH_SOLR_URL: must not contain a query or a fragment');
  });

  test('refuses a user without password and the reverse', () => {
    const base = { SEARCH_ENGINE: 'solr', SEARCH_SOLR_URL: 'http://solr/solr/core' };
    expect(() => searchFrom({ ...base, SEARCH_SOLR_USER: 'fortlet' })).toThrow('SEARCH_SOLR_PASSWORD:');
    expect(() => searchFrom({ ...base, SEARCH_SOLR_PASSWORD: 'x' })).toThrow('SEARCH_SOLR_USER:');
  });

  test('refuses values that are not positive whole numbers', () => {
    for (const [setting, value] of [
      ['SEARCH_TIMEOUT', '0'],
      ['SEARCH_MAX_QUERY_LENGTH', '-1'],
      ['SEARCH_MAX_PAGE_SIZE', '2.5'],
      ['SEARCH_BATCH_SIZE', 'many']
    ]) {
      expect(() => searchFrom({ [setting]: value })).toThrow(`${setting}: "${value}" is not a positive whole number`);
    }
  });

  test('the description never contains credentials', () => {
    const settings = searchFrom({ SEARCH_ENGINE: 'solr', SEARCH_SOLR_URL: 'http://solr/solr/core', SEARCH_SOLR_USER: 'fortlet', SEARCH_SOLR_PASSWORD: 's3cret' });
    const text = describeSearch(settings);
    expect(text).toContain('solr at http://solr/solr/core (with authentication)');
    expect(text).not.toContain('s3cret');
    expect(text).not.toContain('fortlet,');
    expect(describeSearch(searchFrom({}))).toBe('Search: off');
    expect(describeSearch(searchFrom({ SEARCH_ENGINE: 'sqlite' }))).toContain('sqlite (built-in)');
  });
});
