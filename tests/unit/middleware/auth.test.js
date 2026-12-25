/**
 * Unit tests for Auth middleware
 */
import { validateApiKey, apiKeyMatches } from '../../../src/middleware/auth.js';
import { describe, test, beforeEach, jest, expect } from "@jest/globals";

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

describe('Auth Middleware', () => {
  beforeEach(() => {
    mockNext.mockClear();
  });

  test('validateApiKey should pass with valid key', () => {
    const req = mockRequest({}, {}, { 'X-Api-Key': process.env.API_KEY });
    const res = mockResponse();

    validateApiKey(req, res, mockNext);
    expect(mockNext).toHaveBeenCalled();
  });

  test('validateApiKey should reject with invalid key', () => {
    const req = mockRequest({}, {}, { 'X-Api-Key': 'wrong-key' });
    const res = mockResponse();

    validateApiKey(req, res, mockNext);
    expect(res.status).toHaveBeenCalledWith(401);
    expect(mockNext).not.toHaveBeenCalled();
  });
  
  test('validateApiKey should reject with missing key', () => {
    const req = mockRequest();
    const res = mockResponse();

    validateApiKey(req, res, mockNext);
    expect(res.status).toHaveBeenCalledWith(401);
    expect(mockNext).not.toHaveBeenCalled();
  });
});

describe('apiKeyMatches', () => {
  const configured = 'a'.repeat(63) + 'b';

  test('the configured key matches', () => {
    expect(apiKeyMatches(configured, configured)).toBe(true);
  });

  test('a key that differs only in its last character does not match', () => {
    expect(apiKeyMatches('a'.repeat(64), configured)).toBe(false);
  });

  test('a key that differs in its first character does not match', () => {
    expect(apiKeyMatches('b' + 'a'.repeat(62) + 'b', configured)).toBe(false);
  });

  test('shorter and longer keys do not match, and the comparison does not throw', () => {
    expect(apiKeyMatches(configured.slice(0, 10), configured)).toBe(false);
    expect(apiKeyMatches(configured + 'x', configured)).toBe(false);
  });

  test('a missing or empty key does not match', () => {
    expect(apiKeyMatches(undefined, configured)).toBe(false);
    expect(apiKeyMatches('', configured)).toBe(false);
  });

  test('nothing matches when no key is configured', () => {
    expect(apiKeyMatches('', null)).toBe(false);
    expect(apiKeyMatches('', '')).toBe(false);
    expect(apiKeyMatches(undefined, null)).toBe(false);
  });

  test('by default it compares with the configured key of the server', () => {
    expect(apiKeyMatches(process.env.API_KEY)).toBe(true);
    expect(apiKeyMatches(`${process.env.API_KEY}x`)).toBe(false);
  });
});
