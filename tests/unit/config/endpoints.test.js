/**
 * Unit tests for the endpoint settings
 */
import { describe, test, expect } from '@jest/globals';
import { endpointsFrom, EndpointsConfigurationError } from '../../../src/config/endpoints.js';

describe('Endpoint settings', () => {
  test('without settings: no endpoints and the defaults', () => {
    expect(endpointsFrom({})).toEqual({ endpoints: new Map(), lifetime: 300000, staleLimit: 86400000, timeout: 10000, maxSize: 5 * 1024 * 1024 });
    expect(endpointsFrom({ ENDPOINTS: ' ' }).endpoints.size).toBe(0);
  });

  test('reads several endpoints; an address keeps its query', () => {
    const { endpoints } = endpointsFrom({ ENDPOINTS: 'jobs=https://cms.example.org/?type=100, job-filters = http://cms.example.org/feed?type=200&l=1' });

    expect([...endpoints]).toEqual([
      ['jobs', 'https://cms.example.org/?type=100'],
      ['job-filters', 'http://cms.example.org/feed?type=200&l=1']
    ]);
  });

  test('reads the numeric settings', () => {
    expect(endpointsFrom({ ENDPOINT_CACHE_LIFETIME: '60', ENDPOINT_STALE_LIMIT: '3600', ENDPOINT_TIMEOUT: '2', ENDPOINT_MAX_SIZE: '1' }))
      .toEqual({ endpoints: new Map(), lifetime: 60000, staleLimit: 3600000, timeout: 2000, maxSize: 1024 * 1024 });
  });

  test('refuses unusable endpoints and names the setting and the endpoint', () => {
    for (const [value, message] of [
      ['jobs', 'ENDPOINTS: the entry "jobs" is not of the form name=address'],
      ['Jobs=https://cms.example.org/', 'ENDPOINTS: the name "Jobs" may hold'],
      ['jobs_list=https://cms.example.org/', 'ENDPOINTS: the name "jobs_list" may hold'],
      ['jobs=/relative', 'ENDPOINTS: the address "/relative" of the endpoint "jobs" is not an absolute address'],
      ['jobs=ftp://cms.example.org/', 'ENDPOINTS: the address "ftp://cms.example.org/" of the endpoint "jobs" must use http or https'],
      ['jobs=https://cms.example.org/#top', 'must not have a fragment'],
      ['jobs=https://a.example.org/,jobs=https://b.example.org/', 'ENDPOINTS: the endpoint "jobs" is given twice']
    ]) {
      expect(() => endpointsFrom({ ENDPOINTS: value })).toThrow(EndpointsConfigurationError);
      expect(() => endpointsFrom({ ENDPOINTS: value })).toThrow(message);
    }
  });

  test('refuses numeric settings that are not positive whole numbers', () => {
    for (const setting of ['ENDPOINT_CACHE_LIFETIME', 'ENDPOINT_STALE_LIMIT', 'ENDPOINT_TIMEOUT', 'ENDPOINT_MAX_SIZE']) {
      for (const value of ['0', '-1', '2.5', 'soon']) {
        expect(() => endpointsFrom({ [setting]: value })).toThrow(`${setting}: "${value}" is not a positive whole number`);
      }
    }
  });
});
