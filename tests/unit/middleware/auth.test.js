/**
 * Unit tests for Auth middleware
 */
import { validateApiKey, apiKeyMatches, createApiKeyValidator, clientAddress, useAuthFailureLimiter, authenticationBlocked } from '../../../src/middleware/auth.js';
import { createAuthFailureLimiter } from '../../../src/middleware/authFailureLimiter.js';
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

describe('clientAddress', () => {
  test('is the address Express determined', () => {
    expect(clientAddress({ ip: '203.0.113.7' })).toBe('203.0.113.7');
    expect(clientAddress({ ip: '2001:db8::1' })).toBe('2001:db8::1');
  });

  test('gives an IPv4 address mapped into IPv6 as IPv4', () => {
    expect(clientAddress({ ip: '::ffff:127.0.0.1' })).toBe('127.0.0.1');
  });

  test('falls back to the socket', () => {
    expect(clientAddress({ socket: { remoteAddress: '192.0.2.1' } })).toBe('192.0.2.1');
  });
});

describe('API key validator with a limit on failed authentication', () => {
  const request = (key, ip = '203.0.113.7') => ({ ip, header: name => (name === 'X-Api-Key' ? key : undefined) });
  const answer = (validator, req) => {
    const res = mockResponse();
    res.set = jest.fn().mockReturnValue(res);
    const next = jest.fn();
    validator(req, res, next);
    return { res, next };
  };
  const limited = () => createApiKeyValidator(createAuthFailureLimiter({ limit: 2, window: 30 }));

  test('wrong keys are answered with 401 up to the limit, then with 429 and Retry-After', () => {
    const validator = limited();
    expect(answer(validator, request('wrong')).res.status).toHaveBeenCalledWith(401);
    expect(answer(validator, request('wrong')).res.status).toHaveBeenCalledWith(401);
    const { res } = answer(validator, request('wrong'));
    expect(res.status).toHaveBeenCalledWith(429);
    expect(res.set).toHaveBeenCalledWith('Retry-After', '30');
  });

  test('while blocked, the valid key is refused as well', () => {
    const validator = limited();
    answer(validator, request('wrong'));
    answer(validator, request('wrong'));
    const { res, next } = answer(validator, request(process.env.API_KEY));
    expect(res.status).toHaveBeenCalledWith(429);
    expect(next).not.toHaveBeenCalled();
  });

  test('another address with the valid key passes', () => {
    const validator = limited();
    answer(validator, request('wrong'));
    answer(validator, request('wrong'));
    expect(answer(validator, request(process.env.API_KEY, '198.51.100.1')).next).toHaveBeenCalled();
  });

  test('valid requests are not counted', () => {
    const validator = limited();
    for (let i = 0; i < 10; i++) {
      expect(answer(validator, request(process.env.API_KEY)).next).toHaveBeenCalled();
    }
  });

  test('without a limiter, failures are not limited', () => {
    const validator = createApiKeyValidator(null);
    for (let i = 0; i < 20; i++) {
      expect(answer(validator, request('wrong')).res.status).toHaveBeenCalledWith(401);
    }
  });
});

describe('The limiter used by validateApiKey', () => {
  test('is set at start, and authenticationBlocked reports a blocked address', () => {
    const req = { ip: '203.0.113.9', header: () => 'wrong' };
    const res = mockResponse();
    res.set = jest.fn().mockReturnValue(res);
    try {
      useAuthFailureLimiter(createAuthFailureLimiter({ limit: 1, window: 30 }));
      expect(authenticationBlocked(req)).toBe(false);
      validateApiKey(req, res, jest.fn());
      expect(authenticationBlocked(req)).toBe(true);
      expect(authenticationBlocked({ ip: '198.51.100.1' })).toBe(false);
    } finally {
      useAuthFailureLimiter(null);
    }
    expect(authenticationBlocked(req)).toBe(false);
  });
});
