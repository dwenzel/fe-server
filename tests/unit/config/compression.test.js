/**
 * Unit tests for the compression settings
 */
import { describe, test, expect } from '@jest/globals';
import { compressionFrom, CompressionConfigurationError } from '../../../src/config/compression.js';

describe('Compression settings', () => {
  test('defaults: on, 1024 bytes, gzip level 6', () => {
    expect(compressionFrom({})).toEqual({ enabled: true, threshold: 1024, level: 6 });
    expect(compressionFrom({ COMPRESSION: ' ', COMPRESSION_THRESHOLD: '', COMPRESSION_LEVEL: '' })).toEqual({ enabled: true, threshold: 1024, level: 6 });
  });

  test('reads each setting', () => {
    expect(compressionFrom({ COMPRESSION: 'off' }).enabled).toBe(false);
    expect(compressionFrom({ COMPRESSION: ' on ' }).enabled).toBe(true);
    expect(compressionFrom({ COMPRESSION_THRESHOLD: '0' }).threshold).toBe(0);
    expect(compressionFrom({ COMPRESSION_THRESHOLD: '2048' }).threshold).toBe(2048);
    expect(compressionFrom({ COMPRESSION_LEVEL: '1' }).level).toBe(1);
    expect(compressionFrom({ COMPRESSION_LEVEL: '9' }).level).toBe(9);
  });

  test('refuses an unknown value of COMPRESSION and names the setting', () => {
    expect(() => compressionFrom({ COMPRESSION: 'gzip' })).toThrow(CompressionConfigurationError);
    expect(() => compressionFrom({ COMPRESSION: 'gzip' })).toThrow('COMPRESSION: unknown value "gzip"; use on or off');
  });

  test('refuses a threshold that is not a whole number of 0 or more', () => {
    for (const value of ['-1', '1.5', 'big']) {
      expect(() => compressionFrom({ COMPRESSION_THRESHOLD: value })).toThrow(`COMPRESSION_THRESHOLD: "${value}" is not a whole number of 0 or more`);
    }
  });

  test('refuses a level outside 1 to 9 and names the range', () => {
    for (const value of ['0', '10', '12', 'best']) {
      expect(() => compressionFrom({ COMPRESSION_LEVEL: value })).toThrow(`COMPRESSION_LEVEL: "${value}" is not a whole number from 1 to 9`);
    }
  });
});
