/**
 * Unit tests for PagesMiddleware
 */
import PagesMiddleware from '../../../src/middleware/pages.js';
import { v4 as uuidv4 } from 'uuid';
import { describe, test, beforeEach, jest, expect } from "@jest/globals";

// Mock logger
const mockLogger = {
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn()
};

// Mock request and response
const mockRequest = (body = {}, params = {}, headers = {}) => ({
  body,
  params,
  header: jest.fn(name => headers[name]),
  method: 'GET'
});

const mockResponse = () => {
  const res = {};
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  res.send = jest.fn().mockReturnValue(res);
  return res;
};

// Mock next function
const mockNext = jest.fn();

describe('Pages Middleware', () => {
  let pagesMiddleware;

  beforeEach(async () => {
    pagesMiddleware = new PagesMiddleware(mockLogger);
    mockNext.mockClear();
    mockLogger.info.mockClear();
    mockLogger.warn.mockClear();
  });

  test('validatePage should pass valid page', async () => {
    const validPage = {
      id: uuidv4(),
      name: 'Test Page',
      metadata: {
        keywords: ['test']
      }
    };

    const req = mockRequest(validPage);
    const res = mockResponse();

    await pagesMiddleware.validatePage(req, res, mockNext);
    expect(mockNext).toHaveBeenCalled();
  });
  
  describe('translationOf', () => {
    const validate = async page => {
      const res = mockResponse();
      await pagesMiddleware.validatePage(mockRequest(page), res, mockNext);
      return res;
    };

    test('accepts the id of another page, also one that is not stored', async () => {
      await validate({ id: uuidv4(), name: 'Home', locale: 'en-US', translationOf: uuidv4() });

      expect(mockNext).toHaveBeenCalled();
    });

    test('rejects a value that is not a page id and names translationOf', async () => {
      for (const translationOf of ['german-home', 42, null]) {
        mockNext.mockClear();
        const res = await validate({ id: uuidv4(), name: 'Home', translationOf });

        expect(mockNext).not.toHaveBeenCalled();
        expect(res.status).toHaveBeenCalledWith(400);
        expect(res.json.mock.calls[0][0].violations).toEqual([
          expect.objectContaining({ location: '/translationOf', message: 'translationOf must be the id of a page' })
        ]);
      }
    });

    test('rejects the page\'s own id', async () => {
      const id = uuidv4();
      const res = await validate({ id, name: 'Home', translationOf: id });

      expect(mockNext).not.toHaveBeenCalled();
      expect(res.json.mock.calls[0][0].violations).toEqual([
        expect.objectContaining({ location: '/translationOf', message: 'a page cannot be a translation of itself' })
      ]);
    });
  });

  describe('redirect', () => {
    const validate = async page => {
      const res = mockResponse();
      await pagesMiddleware.validatePage(mockRequest(page), res, mockNext);
      return res;
    };
    const violationsOf = res => res.json.mock.calls[0][0].violations;

    test('accepts a page id, firstChild and an address, with or without a status', async () => {
      for (const redirect of [
        { page: uuidv4() },
        { firstChild: true, status: 308 },
        { url: 'https://partner.example.org/start?x=1', status: 301 },
        { url: 'http://example.org' }
      ]) {
        mockNext.mockClear();
        await validate({ id: uuidv4(), name: 'Careers', slug: 'careers', redirect });

        expect(mockNext).toHaveBeenCalled();
      }
    });

    test('rejects other forms and names the location', async () => {
      const id = uuidv4();
      const cases = [
        [{ page: uuidv4(), firstChild: true }, '/redirect'],
        [{}, '/redirect'],
        [{ firstChild: false }, '/redirect/firstChild'],
        [{ url: 'ftp://example.org/' }, '/redirect/url'],
        [{ url: '/careers/jobs' }, '/redirect/url'],
        [{ page: 'careers' }, '/redirect/page'],
        [{ page: id }, '/redirect/page'],
        [{ page: uuidv4(), status: 200 }, '/redirect/status'],
        [{ page: uuidv4(), target: '_blank' }, '/redirect/target'],
        ['careers', '/redirect']
      ];
      for (const [redirect, location] of cases) {
        mockNext.mockClear();
        const res = await validate({ id, name: 'Careers', redirect });

        expect(mockNext).not.toHaveBeenCalled();
        expect(res.status).toHaveBeenCalledWith(400);
        expect(violationsOf(res).map(v => v.location)).toContain(location);
      }
    });

    test('a redirect page has no type, data or slots', async () => {
      const res = await validate({ id: uuidv4(), name: 'Careers', redirect: { firstChild: true }, type: 'default', data: {}, slots: {} });

      expect(violationsOf(res)).toEqual([
        expect.objectContaining({ location: '/type', message: 'a redirect page has no type' }),
        expect.objectContaining({ location: '/data', message: 'a redirect page has no data' }),
        expect.objectContaining({ location: '/slots', message: 'a redirect page has no slots' })
      ]);
    });
  });

  describe('cache', () => {
    const validate = async page => {
      const res = mockResponse();
      await pagesMiddleware.validatePage(mockRequest(page), res, mockNext);
      return res;
    };

    test('accepts a lifetime in seconds, 0 and a year included', async () => {
      for (const maxAge of [0, 86400, 31536000]) {
        mockNext.mockClear();
        await validate({ id: uuidv4(), name: 'Home', cache: { maxAge } });

        expect(mockNext).toHaveBeenCalled();
      }
    });

    test('rejects a lifetime that is not a whole number of seconds in range and names cache.maxAge', async () => {
      for (const maxAge of [-1, 1.5, '60', 31536001, undefined]) {
        mockNext.mockClear();
        const res = await validate({ id: uuidv4(), name: 'Home', cache: { maxAge } });

        expect(mockNext).not.toHaveBeenCalled();
        expect(res.status).toHaveBeenCalledWith(400);
        expect(res.json.mock.calls[0][0].violations).toEqual([
          expect.objectContaining({ location: '/cache/maxAge' })
        ]);
      }
    });

    test('rejects other properties and other values', async () => {
      let res = await validate({ id: uuidv4(), name: 'Home', cache: { lifetime: 60 } });
      expect(res.json.mock.calls[0][0].violations).toEqual([
        expect.objectContaining({ location: '/cache/lifetime', message: 'unknown property lifetime; allowed: maxAge' })
      ]);

      res = await validate({ id: uuidv4(), name: 'Home', cache: 60 });
      expect(res.json.mock.calls[0][0].violations).toEqual([
        expect.objectContaining({ location: '/cache', message: 'cache must be an object with maxAge' })
      ]);
      expect(mockNext).not.toHaveBeenCalled();
    });
  });

  test('validatePage should pass valid root page with empty slug', async () => {
    const validRootPage = {
      id: uuidv4(),
      name: 'Root Page',
      isRoot: true,
      slug: ''
    };

    const req = mockRequest(validRootPage);
    req.method = 'POST';
    const res = mockResponse();

    await pagesMiddleware.validatePage(req, res, mockNext);
    expect(mockNext).toHaveBeenCalled();
  });
  
  test('validatePage should reject root page with non-empty slug', async () => {
    const invalidRootPage = {
      id: uuidv4(),
      name: 'Invalid Root Page',
      isRoot: true,
      slug: 'not-empty'
    };

    const req = mockRequest(invalidRootPage);
    const res = mockResponse();

    await pagesMiddleware.validatePage(req, res, mockNext);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ error: 'Root page must have an empty slug or no slug property' });
    expect(mockNext).not.toHaveBeenCalled();
  });
  
  test('validatePage should reject non-root page with empty slug', async () => {
    const invalidPage = {
      id: uuidv4(),
      name: 'Invalid Page',
      isRoot: false,
      slug: '',
      parent: uuidv4()
    };

    const req = mockRequest(invalidPage);
    const res = mockResponse();

    await pagesMiddleware.validatePage(req, res, mockNext);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ error: 'Non-root pages must have a non-empty slug' });
    expect(mockNext).not.toHaveBeenCalled();
  });
  
  test('validatePage should reject root page with parent', async () => {
    const invalidPage = {
      id: uuidv4(),
      name: 'Invalid Root Page',
      isRoot: true,
      slug: '',
      parent: uuidv4()
    };

    const req = mockRequest(invalidPage);
    const res = mockResponse();

    await pagesMiddleware.validatePage(req, res, mockNext);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ error: 'A root page cannot have a parent' });
    expect(mockNext).not.toHaveBeenCalled();
  });
  
  test('validatePage should reject non-root page without parent', async () => {
    const invalidPage = {
      id: uuidv4(),
      name: 'Invalid Page',
      isRoot: false,
      slug: 'some-slug'
    };

    const req = mockRequest(invalidPage);
    const res = mockResponse();

    await pagesMiddleware.validatePage(req, res, mockNext);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ error: 'Non-root pages must have a parent' });
    expect(mockNext).not.toHaveBeenCalled();
  });

  test('validatePage should reject page without ID', async () => {
    const invalidPage = {
      name: 'Invalid Page'
    };

    const req = mockRequest(invalidPage);
    const res = mockResponse();

    await pagesMiddleware.validatePage(req, res, mockNext);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ error: expect.any(String) }));
    expect(mockNext).not.toHaveBeenCalled();
  });
  
  test('validatePage should reject page with invalid parent UUID', async () => {
    const invalidPage = {
      id: uuidv4(),
      parent: 'not-a-uuid'
    };

    const req = mockRequest(invalidPage);
    const res = mockResponse();

    await pagesMiddleware.validatePage(req, res, mockNext);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ error: 'Invalid UUID format for parent ID' });
    expect(mockNext).not.toHaveBeenCalled();
  });

  test('validatePage should reject page with non-array metadata keywords', async () => {
    const invalidPage = {
      id: uuidv4(),
      metadata: {
        keywords: 'not-an-array'
      }
    };

    const req = mockRequest(invalidPage);
    const res = mockResponse();

    await pagesMiddleware.validatePage(req, res, mockNext);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ error: 'Metadata keywords must be an array' });
    expect(mockNext).not.toHaveBeenCalled();
  });

  test('validatePage should reject the retired items array', async () => {
    const invalidPage = {
      id: uuidv4(),
      items: []
    };

    const req = mockRequest(invalidPage);
    const res = mockResponse();

    await pagesMiddleware.validatePage(req, res, mockNext);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ error: 'items is replaced by slots: the page states its items per slot' });
    expect(mockNext).not.toHaveBeenCalled();
  });

  test('validatePage should reject slots without a content store', async () => {
    const req = mockRequest({ id: uuidv4(), slots: { main: [] } });
    const res = mockResponse();

    await pagesMiddleware.validatePage(req, res, mockNext);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(mockNext).not.toHaveBeenCalled();
  });

  test('createPage should store page and return 201', async () => {
    const page = {
      id: uuidv4(),
      name: 'Test Page'
    };

    const req = mockRequest(page);
    const res = mockResponse();

    await pagesMiddleware.createPage(req, res);
    expect(res.status).toHaveBeenCalledWith(201);
    expect(await pagesMiddleware.hasPage(page.id)).toBe(true);
  });
  
  test('getAllPages should return array of all pages', async () => {
    // Add a few pages
    const page1 = { id: uuidv4(), name: 'Page 1' };
    const page2 = { id: uuidv4(), name: 'Page 2' };
    await pagesMiddleware.repository.replacePage(page1, null);
    await pagesMiddleware.repository.replacePage(page2, null);

    const req = mockRequest();
    const res = mockResponse();

    await pagesMiddleware.getAllPages(req, res);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith(expect.arrayContaining([page1, page2]));
  });

  test('getPage should return 404 for non-existent page', async () => {
    const nonExistentId = uuidv4();
    const req = mockRequest({}, { id: nonExistentId });
    const res = mockResponse();

    await pagesMiddleware.getPage(req, res);
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith({ error: 'Page not found' });
    expect(mockLogger.warn).toHaveBeenCalledWith(expect.stringContaining(nonExistentId));
  });
  
  test('getPage should return page when it exists', async () => {
    const pageId = uuidv4();
    const page = { id: pageId, name: 'Test Page' };
    await pagesMiddleware.repository.replacePage(page, null);
    
    const req = mockRequest({}, { id: pageId });
    const res = mockResponse();
    
    await pagesMiddleware.getPage(req, res);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith(page);
  });
  
  test('updatePage should update existing page and return 200', async () => {
    // Create a page first
    const pageId = uuidv4();
    const originalPage = { id: pageId, name: 'Original Page' };
    await pagesMiddleware.repository.replacePage(originalPage, null);
    
    // Update it
    const updatedPage = { id: pageId, name: 'Updated Page' };
    const req = mockRequest(updatedPage, { id: pageId });
    const res = mockResponse();
    
    await pagesMiddleware.updatePage(req, res);
    expect(res.status).toHaveBeenCalledWith(200);
    
    // Verify page was updated
    const storedPage = await pagesMiddleware.repository.getPage(pageId);
    expect(storedPage).toEqual(updatedPage);
  });
  
  test('updatePage should return 404 for non-existent page', async () => {
    const nonExistentId = uuidv4();
    const updatedPage = { id: nonExistentId, name: 'Updated Page' };
    const req = mockRequest(updatedPage, { id: nonExistentId });
    const res = mockResponse();

    await pagesMiddleware.updatePage(req, res);
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith({ error: 'Page not found' });
    expect(mockLogger.warn).toHaveBeenCalledWith(expect.stringContaining(nonExistentId));
  });
  
  test('deletePage should remove page and return 204', async () => {
    // Create a page first
    const pageId = uuidv4();
    const page = { id: pageId, name: 'Test Page' };
    await pagesMiddleware.repository.replacePage(page, null);
    
    const req = mockRequest({}, { id: pageId });
    const res = mockResponse();
    
    await pagesMiddleware.deletePage(req, res);
    expect(res.status).toHaveBeenCalledWith(204);
    expect(await pagesMiddleware.hasPage(pageId)).toBe(false);
  });
  
  test('deletePage should block deletion of root page with children', async () => {
    // Create a root page
    const rootId = uuidv4();
    const rootPage = { id: rootId, name: 'Root Page', isRoot: true };
    await pagesMiddleware.repository.replacePage(rootPage, null);
    
    // Create a child page
    const childId = uuidv4();
    const childPage = { id: childId, name: 'Child Page', parent: rootId };
    await pagesMiddleware.repository.replacePage(childPage, null);
    
    const req = mockRequest({}, { id: rootId });
    const res = mockResponse();
    
    await pagesMiddleware.deletePage(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ 
      error: 'Cannot delete the root page while it has child pages. Delete all child pages first.' 
    });
    expect(await pagesMiddleware.hasPage(rootId)).toBe(true);
  });
  
  test('deletePage should return 404 for non-existent page', async () => {
    const nonExistentId = uuidv4();
    const req = mockRequest({}, { id: nonExistentId });
    const res = mockResponse();

    await pagesMiddleware.deletePage(req, res);
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith({ error: 'Page not found' });
    expect(mockLogger.warn).toHaveBeenCalledWith(expect.stringContaining(nonExistentId));
  });
  
  test('getRouter should return router instance', async () => {
    const router = pagesMiddleware.getRouter();
    expect(router).toBeDefined();
  });
  
  test('findRootPage should return the root page', async () => {
    // Create a few pages, including a root page
    const rootPage = { id: uuidv4(), name: 'Root Page', isRoot: true };
    const page1 = { id: uuidv4(), name: 'Page 1' };
    const page2 = { id: uuidv4(), name: 'Page 2' };
    
    await pagesMiddleware.repository.replacePage(rootPage, null);
    await pagesMiddleware.repository.replacePage(page1, null);
    await pagesMiddleware.repository.replacePage(page2, null);
    
    const result = await pagesMiddleware.findRootPage();
    expect(result).toEqual(rootPage);
  });
  
  test('findRootPage should return null if no root page exists', async () => {
    // Create a few non-root pages
    const page1 = { id: uuidv4(), name: 'Page 1' };
    const page2 = { id: uuidv4(), name: 'Page 2' };
    
    await pagesMiddleware.repository.replacePage(page1, null);
    await pagesMiddleware.repository.replacePage(page2, null);
    
    const result = await pagesMiddleware.findRootPage();
    expect(result).toBeNull();
  });
  
  test('findChildPages should return all child pages for a parent', async () => {
    // Create a parent page
    const parentId = uuidv4();
    const parentPage = { id: parentId, name: 'Parent Page' };
    
    // Create child pages
    const child1 = { id: uuidv4(), name: 'Child 1', parent: parentId };
    const child2 = { id: uuidv4(), name: 'Child 2', parent: parentId };
    
    // Create an unrelated page
    const unrelatedPage = { id: uuidv4(), name: 'Unrelated Page' };
    
    await pagesMiddleware.repository.replacePage(parentPage, null);
    await pagesMiddleware.repository.replacePage(child1, null);
    await pagesMiddleware.repository.replacePage(child2, null);
    await pagesMiddleware.repository.replacePage(unrelatedPage, null);
    
    const children = await pagesMiddleware.findChildPages(parentId);
    expect(children).toHaveLength(2);
    expect(children).toEqual(expect.arrayContaining([child1, child2]));
  });
  
  test('hasChildren should return true when page has children', async () => {
    // Create a parent page
    const parentId = uuidv4();
    const parentPage = { id: parentId, name: 'Parent Page' };
    
    // Create a child page
    const childId = uuidv4();
    const childPage = { id: childId, name: 'Child Page', parent: parentId };
    
    await pagesMiddleware.repository.replacePage(parentPage, null);
    await pagesMiddleware.repository.replacePage(childPage, null);
    
    expect(await pagesMiddleware.hasChildren(parentId)).toBe(true);
  });
  
  test('hasChildren should return false when page has no children', async () => {
    // Create a page without children
    const pageId = uuidv4();
    const page = { id: pageId, name: 'Page Without Children' };
    
    await pagesMiddleware.repository.replacePage(page, null);
    
    expect(await pagesMiddleware.hasChildren(pageId)).toBe(false);
  });
});