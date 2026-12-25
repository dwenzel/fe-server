/**
 * Settings of the limit on failed authentication and of the trusted proxies.
 */
import { describe, test, expect } from '@jest/globals';
import { authLimitFrom, trustProxyFrom, AuthLimitConfigurationError } from '../../../src/config/auth-limit.js';

describe('AUTH_FAILURE_LIMIT and AUTH_FAILURE_WINDOW', () => {
  test('default to 10 failures within 60 seconds', () => {
    expect(authLimitFrom({})).toEqual({ limit: 10, window: 60 });
    expect(authLimitFrom({ AUTH_FAILURE_LIMIT: ' ', AUTH_FAILURE_WINDOW: '' })).toEqual({ limit: 10, window: 60 });
  });

  test('take whole numbers; a limit of 0 turns the limit off', () => {
    expect(authLimitFrom({ AUTH_FAILURE_LIMIT: '3', AUTH_FAILURE_WINDOW: '2' })).toEqual({ limit: 3, window: 2 });
    expect(authLimitFrom({ AUTH_FAILURE_LIMIT: '0' }).limit).toBe(0);
  });

  test('refuse other values and name the setting', () => {
    expect(() => authLimitFrom({ AUTH_FAILURE_LIMIT: 'ten' })).toThrow(/^AUTH_FAILURE_LIMIT: "ten" is not a whole number of 0 or more/);
    expect(() => authLimitFrom({ AUTH_FAILURE_LIMIT: '-1' })).toThrow(AuthLimitConfigurationError);
    expect(() => authLimitFrom({ AUTH_FAILURE_WINDOW: '0' })).toThrow(/^AUTH_FAILURE_WINDOW: "0" is not a whole number of 1 or more/);
    expect(() => authLimitFrom({ AUTH_FAILURE_WINDOW: '1.5' })).toThrow(/^AUTH_FAILURE_WINDOW/);
  });
});

describe('TRUST_PROXY', () => {
  test('is off by default', () => {
    expect(trustProxyFrom({})).toBe(false);
    expect(trustProxyFrom({ TRUST_PROXY: '' })).toBe(false);
  });

  test('takes true, false and a number of hops', () => {
    expect(trustProxyFrom({ TRUST_PROXY: 'true' })).toBe(true);
    expect(trustProxyFrom({ TRUST_PROXY: 'false' })).toBe(false);
    expect(trustProxyFrom({ TRUST_PROXY: '1' })).toBe(1);
  });

  test('takes addresses, CIDR ranges and the names Express knows', () => {
    expect(trustProxyFrom({ TRUST_PROXY: '10.0.0.1' })).toBe('10.0.0.1');
    expect(trustProxyFrom({ TRUST_PROXY: ' 10.0.0.0/8 , fd00::/8,loopback ' })).toBe('10.0.0.0/8, fd00::/8, loopback');
  });

  test('refuses anything else and names the setting and the entry', () => {
    expect(() => trustProxyFrom({ TRUST_PROXY: 'sometimes' })).toThrow(/^TRUST_PROXY: "sometimes" is not/);
    expect(() => trustProxyFrom({ TRUST_PROXY: '10.0.0.0/33' })).toThrow(/"10.0.0.0\/33"/);
    expect(() => trustProxyFrom({ TRUST_PROXY: '10.0.0.1,' })).toThrow(/^TRUST_PROXY/);
    expect(() => trustProxyFrom({ TRUST_PROXY: '::1/129' })).toThrow(/^TRUST_PROXY/);
  });
});
