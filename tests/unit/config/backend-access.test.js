/**
 * Settings of the backend port and of the address allowlist.
 */
import { describe, test, expect } from '@jest/globals';
import { backendAccessFrom } from '../../../src/config/backend-access.js';

const server = { port: 8080, host: '0.0.0.0' };

describe('Backend access settings', () => {
  test('without settings nothing is restricted', () => {
    expect(backendAccessFrom({}, server)).toEqual({ port: null, host: '0.0.0.0', allowed: null, allowedEntries: [] });
  });

  test('BACKEND_PORT with HOST as default host, or BACKEND_HOST', () => {
    expect(backendAccessFrom({ BACKEND_PORT: '8081' }, server)).toMatchObject({ port: 8081, host: '0.0.0.0' });
    expect(backendAccessFrom({ BACKEND_PORT: '8081', BACKEND_HOST: '127.0.0.1' }, server)).toMatchObject({ port: 8081, host: '127.0.0.1' });
  });

  test('BACKEND_PORT must be a port and differ from PORT', () => {
    expect(() => backendAccessFrom({ BACKEND_PORT: 'http' }, server)).toThrow(/^BACKEND_PORT: "http" is not a port/);
    expect(() => backendAccessFrom({ BACKEND_PORT: '70000' }, server)).toThrow(/^BACKEND_PORT/);
    expect(() => backendAccessFrom({ BACKEND_PORT: '8080' }, server)).toThrow(/^BACKEND_PORT: 8080 is also PORT/);
    expect(() => backendAccessFrom({ BACKEND_PORT: '8080' }, { port: '8080', host: '0.0.0.0' })).toThrow(/^BACKEND_PORT/);
  });

  test('BACKEND_HOST without BACKEND_PORT is refused', () => {
    expect(() => backendAccessFrom({ BACKEND_HOST: '127.0.0.1' }, server)).toThrow(/^BACKEND_HOST: is set without BACKEND_PORT/);
  });

  test('BACKEND_ALLOWED_ADDRESSES takes IPv4 and IPv6 addresses and ranges', () => {
    const { allowed, allowedEntries } = backendAccessFrom({ BACKEND_ALLOWED_ADDRESSES: '10.0.0.0/8, 192.0.2.7,2001:db8::/32, ::1' }, server);
    expect(allowedEntries).toEqual(['10.0.0.0/8', '192.0.2.7', '2001:db8::/32', '::1']);
    expect(allowed.check('10.1.2.3', 'ipv4')).toBe(true);
    expect(allowed.check('192.0.2.7', 'ipv4')).toBe(true);
    expect(allowed.check('192.0.2.8', 'ipv4')).toBe(false);
    expect(allowed.check('2001:db8::5', 'ipv6')).toBe(true);
    expect(allowed.check('::1', 'ipv6')).toBe(true);
  });

  test('an invalid entry is refused and named', () => {
    expect(() => backendAccessFrom({ BACKEND_ALLOWED_ADDRESSES: '10.0.0.0/33' }, server)).toThrow(/^BACKEND_ALLOWED_ADDRESSES: "10.0.0.0\/33" is not/);
    expect(() => backendAccessFrom({ BACKEND_ALLOWED_ADDRESSES: '10.0.0.1,example.org' }, server)).toThrow(/"example.org"/);
    expect(() => backendAccessFrom({ BACKEND_ALLOWED_ADDRESSES: '10.0.0.1,' }, server)).toThrow(/^BACKEND_ALLOWED_ADDRESSES/);
  });
});
