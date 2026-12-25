/**
 * CORS_ORIGINS: any origin by default, off, or a list of origins.
 */
import { describe, test, expect } from '@jest/globals';
import { corsFrom } from '../../../src/config/cors.js';

describe('CORS settings', () => {
  test('any origin by default and with *', () => {
    expect(corsFrom({})).toEqual({ enabled: true, origins: '*' });
    expect(corsFrom({ CORS_ORIGINS: ' * ' })).toEqual({ enabled: true, origins: '*' });
  });

  test('off', () => {
    expect(corsFrom({ CORS_ORIGINS: 'off' })).toEqual({ enabled: false, origins: [] });
  });

  test('a list of origins, with ports', () => {
    expect(corsFrom({ CORS_ORIGINS: 'https://www.example.org, http://localhost:5173' }))
      .toEqual({ enabled: true, origins: ['https://www.example.org', 'http://localhost:5173'] });
  });

  test.each([
    ['https://www.example.org/path', 'a path'],
    ['https://www.example.org/', 'a trailing slash'],
    ['www.example.org', 'no scheme'],
    ['ftp://www.example.org', 'another scheme'],
    ['https://www.example.org,', 'an empty entry'],
    ['https://www.example.org?x=1', 'a query']
  ])('refuses %s (%s) and names the setting', (value) => {
    expect(() => corsFrom({ CORS_ORIGINS: value })).toThrow(/^CORS_ORIGINS: /);
  });
});
