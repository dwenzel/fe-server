/**
 * Tests for slug resolver middleware
 */
import { describe, test, expect, beforeEach, jest } from '@jest/globals';

// Mock the logger
jest.mock('../../../../src/services/logger.js', () => ({
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn()
}));

import { createSlugResolver, parseSlugPath } from '../../../../src/middleware/pages/slugResolver.js';
import { MemoryRepository } from '../../../../src/services/storage/memory-repository.js';

describe('Slug Resolver Middleware', () => {
  describe('parseSlugPath', () => {
    test('should handle empty path', () => {
      expect(parseSlugPath('')).toEqual([]);
    });

    test('should handle path with leading and trailing slashes', () => {
      expect(parseSlugPath('/about/team/')).toEqual(['about', 'team']);
    });

    test('should handle path with multiple slashes', () => {
      expect(parseSlugPath('///about///team///')).toEqual(['about', 'team']);
    });

    test('should return empty array for root path', () => {
      expect(parseSlugPath('/')).toEqual([]);
    });
  });

  describe('slugResolver middleware', () => {
    let pagesMiddleware;
    let mockPages;

    // A hierarchy of pages in a repository
    beforeEach(async () => {
      mockPages = [
        { id: 'root-id', isRoot: true, slug: '' },
        { id: 'about-id', parent: 'root-id', slug: 'about' },
        { id: 'team-id', parent: 'about-id', slug: 'team' },
        { id: 'products-id', parent: 'root-id', slug: 'products' },
        { id: 'product1-id', parent: 'products-id', slug: 'widget-x' }
      ];
      const repository = new MemoryRepository();
      for (const page of mockPages) {
        await repository.replacePage(page, null);
      }
      pagesMiddleware = { repository };
    });

    const resolve = async (path) => {
      const req = { path };
      const next = jest.fn();
      await createSlugResolver(pagesMiddleware)(req, {}, next);
      expect(next).toHaveBeenCalledWith();
      return req.resolvedPage;
    };

    test('should resolve root path to root page', async () => {
      expect(await resolve('/')).toEqual(mockPages[0]);
    });

    test('should resolve first-level slug path correctly', async () => {
      expect(await resolve('/about')).toEqual(mockPages[1]);
    });

    test('should resolve nested slug path correctly', async () => {
      expect(await resolve('/about/team')).toEqual(mockPages[2]);
      expect(await resolve('/products/widget-x/')).toEqual(mockPages[4]);
    });

    test('should handle non-existent slug path', async () => {
      expect(await resolve('/non-existent')).toBeUndefined();
      expect(await resolve('/about/widget-x')).toBeUndefined();
    });

    test('keeps the nearest page above an unmatched path', async () => {
      const req = { path: '/about/missing/deeper' };
      await createSlugResolver(pagesMiddleware)(req, {}, jest.fn());
      expect(req.resolvedPage).toBeUndefined();
      expect(req.nearestPage).toEqual(mockPages[1]);
    });

    test('keeps no nearest page for a matched path or without a root page', async () => {
      const matched = { path: '/about' };
      await createSlugResolver(pagesMiddleware)(matched, {}, jest.fn());
      expect(matched.nearestPage).toBeUndefined();

      pagesMiddleware = { repository: new MemoryRepository() };
      const empty = { path: '/about' };
      await createSlugResolver(pagesMiddleware)(empty, {}, jest.fn());
      expect(empty.nearestPage).toBeUndefined();
    });

    test('should handle path with query parameters', async () => {
      expect(await resolve('/about?param=value')).toEqual(mockPages[1]);
    });

    test('should leave API paths to the API', async () => {
      expect(await resolve('/api/v1/pages')).toBeUndefined();
    });

    test('should resolve nothing without a root page', async () => {
      pagesMiddleware = { repository: new MemoryRepository() };
      expect(await resolve('/')).toBeUndefined();
      expect(await resolve('/about')).toBeUndefined();
    });
  });

  describe('record addresses', () => {
    let pagesMiddleware;
    let recordPages;
    const jobs = { '7': { id: 7, title: 'Seven' } };

    beforeEach(async () => {
      const repository = new MemoryRepository();
      for (const page of [
        { id: 'root-id', isRoot: true, slug: '', type: 'default' },
        { id: 'ad-id', parent: 'root-id', slug: 'ad', type: 'job-detail' },
        { id: 'apply-id', parent: 'ad-id', slug: 'apply', type: 'default' }
      ]) {
        await repository.replacePage(page, null);
      }
      pagesMiddleware = { repository };
      recordPages = {
        calls: [],
        has: type => type === 'job-detail',
        find: async (type, rest, headers) => {
          recordPages.calls.push({ type, rest, headers });
          if (rest[0] === 'down') {
            return { status: 504 };
          }
          const record = jobs[rest[rest.length - 1].split('-').pop()];
          return rest.length === 2 && rest[0] === 'job' && record ? { record: { ...record, key: '7' }, fresh: 1000 } : null;
        }
      };
    });

    const resolve = async (path) => {
      const req = { path, headers: { 'accept-language': 'de' } };
      await createSlugResolver(pagesMiddleware, recordPages)(req, {}, jest.fn());
      return req;
    };

    test('an address naming a record resolves to the record page with the record', async () => {
      const req = await resolve('/ad/job/seven-7');

      expect(req.resolvedPage.id).toBe('ad-id');
      expect(req.record).toEqual({ record: { id: 7, title: 'Seven', key: '7' }, fresh: 1000 });
      expect(recordPages.calls).toEqual([{ type: 'job-detail', rest: ['job', 'seven-7'], headers: { 'accept-language': 'de' } }]);
    });

    test('an address naming no record keeps the record page as nearest page', async () => {
      const req = await resolve('/ad/job/eight-8');

      expect(req.resolvedPage).toBeUndefined();
      expect(req.record).toBeUndefined();
      expect(req.nearestPage.id).toBe('ad-id');
    });

    test('a source without a usable answer is kept as a failure with the record page', async () => {
      const req = await resolve('/ad/down/x-1');

      expect(req.resolvedPage).toBeUndefined();
      expect(req.recordFailure).toEqual({ status: 504, page: expect.objectContaining({ id: 'ad-id' }) });
    });

    test('a stored page below a record page and the record page itself are pages as before', async () => {
      expect((await resolve('/ad/apply')).resolvedPage.id).toBe('apply-id');
      expect((await resolve('/ad')).resolvedPage.id).toBe('ad-id');
      expect(recordPages.calls).toEqual([]);
    });

    test('below other pages nothing is looked up', async () => {
      const req = await resolve('/other/job/seven-7');

      expect(req.nearestPage.id).toBe('root-id');
      expect(recordPages.calls).toEqual([]);
    });
  });
});
