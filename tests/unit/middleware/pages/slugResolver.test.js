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
});
