/**
 * Unit tests for the page cache settings
 */
import { describe, test, expect } from '@jest/globals';
import { pageCacheFrom, PageCacheConfigurationError } from '../../../src/config/page-cache.js';

const MB = 1024 * 1024;

describe('Page cache settings', () => {
  test('defaults: memory, one day, 256 MB', () => {
    expect(pageCacheFrom({})).toEqual({ backend: 'memory', lifetime: 86400, maxSize: 256 * MB });
    expect(pageCacheFrom({ PAGE_CACHE: ' ', PAGE_CACHE_LIFETIME: '', PAGE_CACHE_MAX_SIZE: '' })).toEqual({ backend: 'memory', lifetime: 86400, maxSize: 256 * MB });
  });

  test('reads each setting', () => {
    expect(pageCacheFrom({ PAGE_CACHE: 'off' }).backend).toBe('off');
    expect(pageCacheFrom({ PAGE_CACHE: ' memory ' }).backend).toBe('memory');
    expect(pageCacheFrom({ PAGE_CACHE_LIFETIME: '60' }).lifetime).toBe(60);
    expect(pageCacheFrom({ PAGE_CACHE_MAX_SIZE: '16' }).maxSize).toBe(16 * MB);
  });

  test('refuses an unknown backend and names the setting and the backends', () => {
    expect(() => pageCacheFrom({ PAGE_CACHE: 'disk' })).toThrow(PageCacheConfigurationError);
    expect(() => pageCacheFrom({ PAGE_CACHE: 'disk' })).toThrow('PAGE_CACHE: unknown backend "disk"; use one of memory, off');
  });

  test('refuses values that are not positive whole numbers', () => {
    for (const [setting, value] of [
      ['PAGE_CACHE_LIFETIME', '0'],
      ['PAGE_CACHE_LIFETIME', '-5'],
      ['PAGE_CACHE_LIFETIME', '1.5'],
      ['PAGE_CACHE_MAX_SIZE', 'big'],
      ['PAGE_CACHE_MAX_SIZE', '0']
    ]) {
      expect(() => pageCacheFrom({ [setting]: value })).toThrow(`${setting}: "${value}" is not a positive whole number`);
    }
  });
});
