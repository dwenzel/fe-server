/**
 * CONTENT_SECURITY_POLICY and CSP_REPORT_URI.
 */
import { describe, test, expect } from '@jest/globals';
import { contentSecurityPolicyFrom } from '../../../src/config/content-security-policy.js';

describe('Content Security Policy settings', () => {
  test('defaults: report-only, no report target', () => {
    expect(contentSecurityPolicyFrom({})).toEqual({ mode: 'report-only', reportUri: null });
  });

  test('valid values, case of the mode ignored', () => {
    expect(contentSecurityPolicyFrom({ CONTENT_SECURITY_POLICY: 'ENFORCE' }).mode).toBe('enforce');
    expect(contentSecurityPolicyFrom({ CONTENT_SECURITY_POLICY: 'off' }).mode).toBe('off');
    expect(contentSecurityPolicyFrom({ CSP_REPORT_URI: ' https://reports.example.org/csp ' }).reportUri).toBe('https://reports.example.org/csp');
  });

  test.each([
    ['CONTENT_SECURITY_POLICY', 'strict'],
    ['CSP_REPORT_URI', 'https://a.example.org/csp; script-src *'],
    ['CSP_REPORT_URI', 'https://a.example.org/csp https://b.example.org/csp']
  ])('refuses %s=%s and names the setting', (setting, value) => {
    expect(() => contentSecurityPolicyFrom({ [setting]: value })).toThrow(new RegExp(`^${setting}: `));
  });
});
