/**
 * SECURITY_HEADERS, FRAME_OPTIONS and HSTS_MAX_AGE.
 */
import { describe, test, expect } from '@jest/globals';
import { securityHeadersFrom } from '../../../src/config/security-headers.js';

describe('Security header settings', () => {
  test('defaults: on, SAMEORIGIN, no HSTS', () => {
    expect(securityHeadersFrom({})).toEqual({ enabled: true, frameOptions: 'SAMEORIGIN', hstsMaxAge: 0 });
  });

  test('valid values, case ignored', () => {
    expect(securityHeadersFrom({ SECURITY_HEADERS: 'OFF' }).enabled).toBe(false);
    expect(securityHeadersFrom({ FRAME_OPTIONS: 'deny' }).frameOptions).toBe('DENY');
    expect(securityHeadersFrom({ FRAME_OPTIONS: 'off' }).frameOptions).toBeNull();
    expect(securityHeadersFrom({ HSTS_MAX_AGE: '31536000' }).hstsMaxAge).toBe(31536000);
    expect(securityHeadersFrom({ HSTS_MAX_AGE: '0' }).hstsMaxAge).toBe(0);
  });

  test.each([
    ['SECURITY_HEADERS', 'yes'],
    ['FRAME_OPTIONS', 'ALLOW-FROM https://cms.example.org'],
    ['HSTS_MAX_AGE', '1y'],
    ['HSTS_MAX_AGE', '-1']
  ])('refuses %s=%s and names the setting', (setting, value) => {
    expect(() => securityHeadersFrom({ [setting]: value })).toThrow(new RegExp(`^${setting}: `));
  });
});
