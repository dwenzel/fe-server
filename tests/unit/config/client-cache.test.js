/**
 * Unit tests: client caching settings and header values
 */
import { describe, test, expect } from '@jest/globals';
import {
  clientCacheFrom, pageCacheControl, assetCacheControl, CLIENT_CACHE_DEFAULTS, ClientCacheConfigurationError
} from '../../../src/config/client-cache.js';

describe('clientCacheFrom', () => {
  test('has defaults that need no configuration', () => {
    expect(clientCacheFrom({})).toEqual(CLIENT_CACHE_DEFAULTS);
    expect(clientCacheFrom({ CLIENT_CACHE_PAGE_MAX_AGE: ' ' })).toEqual(CLIENT_CACHE_DEFAULTS);
  });

  test('reads whole numbers of seconds, 0 included', () => {
    expect(clientCacheFrom({ CLIENT_CACHE_PAGE_MAX_AGE: '60', CLIENT_CACHE_SHARED_MAX_AGE: '0', CLIENT_CACHE_ASSET_MAX_AGE: '600' }))
      .toEqual({ pageMaxAge: 60, sharedMaxAge: 0, assetMaxAge: 600 });
  });

  test.each(['CLIENT_CACHE_PAGE_MAX_AGE', 'CLIENT_CACHE_SHARED_MAX_AGE', 'CLIENT_CACHE_ASSET_MAX_AGE'])('names %s when it cannot be used', setting => {
    for (const value of ['soon', '-1', '1.5']) {
      expect(() => clientCacheFrom({ [setting]: value })).toThrow(ClientCacheConfigurationError);
      expect(() => clientCacheFrom({ [setting]: value })).toThrow(new RegExp(`^${setting}: `));
    }
  });
});

describe('pageCacheControl', () => {
  const defaults = clientCacheFrom({});

  test('sends no-cache without a lifetime', () => {
    expect(pageCacheControl(defaults)).toBe('no-cache');
    expect(pageCacheControl(defaults, 0)).toBe('no-cache');
  });

  test('sends the page or view lifetime', () => {
    expect(pageCacheControl(defaults, 86400)).toBe('public, max-age=86400');
  });

  test('falls back to the operator default and adds the shared lifetime', () => {
    const settings = clientCacheFrom({ CLIENT_CACHE_PAGE_MAX_AGE: '60', CLIENT_CACHE_SHARED_MAX_AGE: '300' });
    expect(pageCacheControl(settings)).toBe('public, max-age=60, s-maxage=300');
    expect(pageCacheControl(settings, 3600)).toBe('public, max-age=3600, s-maxage=300');
  });
});

describe('pageCacheControl with a limit', () => {
  test('bounds max-age and s-maxage by the seconds the answer may be kept', () => {
    const settings = clientCacheFrom({ CLIENT_CACHE_PAGE_MAX_AGE: '600', CLIENT_CACHE_SHARED_MAX_AGE: '3600' });
    expect(pageCacheControl(settings, undefined, 120)).toBe('public, max-age=120, s-maxage=120');
    expect(pageCacheControl(settings, 60, 120)).toBe('public, max-age=60, s-maxage=120');
    expect(pageCacheControl(settings, 60, 0)).toBe('no-cache, s-maxage=0');
  });
});

describe('assetCacheControl', () => {
  test('keeps versioned files for the asset lifetime', () => {
    expect(assetCacheControl(clientCacheFrom({}))).toBe('public, max-age=31536000, immutable');
  });
});
