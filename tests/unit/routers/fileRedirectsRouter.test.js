/**
 * Unit tests: provisional redirects of file paths to a file host
 */
import { describe, test, expect, jest } from '@jest/globals';
import { redirectFor, hasDotSegment, createFileRedirectsRouter, REDIRECT_MAX_AGE } from '../../../src/routers/fileRedirectsRouter.js';
import { startFileRedirects, FileRedirectsConfigurationError } from '../../../src/config/file-redirects.js';

const redirects = [
  { prefix: '/fileadmin/', base: 'https://cms.example.org' },
  { prefix: '/media/', base: 'https://files.example.org/site' }
];

describe('redirectFor', () => {
  test('base + path + query, as received', () => {
    expect(redirectFor(redirects, '/fileadmin/_processed_/a/b/photo.jpg?v=2'))
      .toEqual({ target: 'https://cms.example.org/fileadmin/_processed_/a/b/photo.jpg?v=2' });
    expect(redirectFor(redirects, '/media/doc.pdf')).toEqual({ target: 'https://files.example.org/site/media/doc.pdf' });
    expect(redirectFor(redirects, '/fileadmin/Gr%C3%BCn%20Bild.jpg'))
      .toEqual({ target: 'https://cms.example.org/fileadmin/Gr%C3%BCn%20Bild.jpg' });
  });

  test('no redirect outside the prefixes, nor for the prefix without its slash', () => {
    expect(redirectFor(redirects, '/about')).toBeNull();
    expect(redirectFor(redirects, '/fileadmin')).toBeNull();
    expect(redirectFor(redirects, '/about?x=/fileadmin/a.jpg')).toBeNull();
  });

  test('a dot segment, also encoded, is not found', () => {
    expect(redirectFor(redirects, '/fileadmin/../api/v1/pages')).toEqual({ notFound: true });
    expect(redirectFor(redirects, '/fileadmin/%2E%2e/secret')).toEqual({ notFound: true });
    expect(redirectFor(redirects, '/fileadmin/./a.jpg')).toEqual({ notFound: true });
    expect(hasDotSegment('/fileadmin/a..b.jpg')).toBe(false);
  });
});

describe('the router', () => {
  const run = (method, url, list = redirects) => {
    const res = { set: jest.fn(), redirect: jest.fn(), status: jest.fn(() => res), type: jest.fn(() => res), send: jest.fn() };
    const next = jest.fn();
    createFileRedirectsRouter(list)({ method, originalUrl: url }, res, next);
    return { res, next };
  };

  test('GET and HEAD under a prefix answer 307 with a short cache time', () => {
    for (const method of ['GET', 'HEAD']) {
      const { res, next } = run(method, '/fileadmin/a.jpg');
      expect(res.redirect).toHaveBeenCalledWith(307, 'https://cms.example.org/fileadmin/a.jpg');
      expect(res.set).toHaveBeenCalledWith('Cache-Control', `max-age=${REDIRECT_MAX_AGE}`);
      expect(next).not.toHaveBeenCalled();
    }
  });

  test('other methods, other paths and no configuration pass on', () => {
    expect(run('POST', '/fileadmin/upload').next).toHaveBeenCalled();
    expect(run('GET', '/about').next).toHaveBeenCalled();
    expect(run('GET', '/fileadmin/a.jpg', []).next).toHaveBeenCalled();
  });

  test('a dot segment answers 404', () => {
    const { res, next } = run('GET', '/fileadmin/../api/v1/pages');
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.redirect).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
  });
});

describe('the check at start', () => {
  test('accepts prefixes apart from the API and the set public path', () => {
    expect(startFileRedirects('/fileadmin/=https://cms.example.org', '/assets')).toEqual([{ prefix: '/fileadmin/', base: 'https://cms.example.org' }]);
    expect(startFileRedirects(undefined, '/assets')).toEqual([]);
  });

  test('refuses a prefix overlapping the API or the public path of the starting set', () => {
    expect(() => startFileRedirects('/api/=https://cms.example.org', '/assets')).toThrow(FileRedirectsConfigurationError);
    expect(() => startFileRedirects('/api/=https://cms.example.org', '/assets')).toThrow('the prefix "/api/" overlaps "/api/"');
    expect(() => startFileRedirects('/assets/legacy/=https://cms.example.org', '/assets')).toThrow('overlaps "/assets"');
  });
});
