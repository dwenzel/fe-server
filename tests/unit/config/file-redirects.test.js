/**
 * Unit tests: the provisional file redirects of the configuration (FILE_REDIRECTS)
 */
import { describe, test, expect } from '@jest/globals';
import { fileRedirectsFrom, overlapsWith, overlaps, FileRedirectsConfigurationError } from '../../../src/config/file-redirects.js';

describe('FILE_REDIRECTS', () => {
  test('none when missing or empty', () => {
    expect(fileRedirectsFrom(undefined)).toEqual([]);
    expect(fileRedirectsFrom('  ')).toEqual([]);
  });

  test('pairs of prefix and base, whitespace ignored, trailing slash of the base removed', () => {
    expect(fileRedirectsFrom(' /fileadmin/ = https://cms.example.org/ , /media/=http://files.example.org/site ')).toEqual([
      { prefix: '/fileadmin/', base: 'https://cms.example.org' },
      { prefix: '/media/', base: 'http://files.example.org/site' }
    ]);
  });

  test.each([
    ['fileadmin/=https://cms.example.org', 'must begin and end with "/"'],
    ['/fileadmin=https://cms.example.org', 'must begin and end with "/"'],
    ['/=https://cms.example.org', 'must not be "/" alone'],
    ['/fileadmin/', 'not of the form prefix=base'],
    ['/fileadmin/=cms.example.org', 'is not an absolute address'],
    ['/fileadmin/=ftp://cms.example.org', 'must use http or https'],
    ['/fileadmin/=https://cms.example.org/?a=1', 'must not have a query or fragment'],
    ['/fileadmin/=https://cms.example.org#top', 'must not have a query or fragment'],
    ['/files/=https://a.example.org,/files/sub/=https://b.example.org', 'overlap']
  ])('refuses %s', (value, message) => {
    expect(() => fileRedirectsFrom(value)).toThrow(FileRedirectsConfigurationError);
    expect(() => fileRedirectsFrom(value)).toThrow(message);
  });

  test('overlap of a prefix with the API or the public path of a set', () => {
    const redirects = fileRedirectsFrom('/fileadmin/=https://cms.example.org,/api/v1/files/=https://cms.example.org,/assets/legacy/=https://cms.example.org');
    expect(overlapsWith(redirects, ['/api/', '/assets'])).toEqual([
      { prefix: '/api/v1/files/', path: '/api/' },
      { prefix: '/assets/legacy/', path: '/assets' }
    ]);
    expect(overlaps('/assets/', '/assets-old')).toBe(false);
    expect(overlaps('/fileadmin/', '/fileadmin')).toBe(true);
  });
});
