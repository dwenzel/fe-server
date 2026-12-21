/**
 * Unit tests: the configured time zone
 */
import { describe, test, expect } from '@jest/globals';
import { timeZoneFrom, TimeZoneConfigurationError, DEFAULT_TIME_ZONE } from '../../../src/config/time.js';

describe('TIME_ZONE', () => {
  test('defaults to UTC when missing or empty', () => {
    expect(DEFAULT_TIME_ZONE).toBe('UTC');
    expect(timeZoneFrom(undefined)).toBe('UTC');
    expect(timeZoneFrom(' ')).toBe('UTC');
  });

  test('accepts an IANA name known to Intl', () => {
    expect(timeZoneFrom('Europe/Berlin')).toBe('Europe/Berlin');
    expect(timeZoneFrom('America/New_York')).toBe('America/New_York');
  });

  test('rejects an unknown name', () => {
    expect(() => timeZoneFrom('Europe/Atlantis')).toThrow(TimeZoneConfigurationError);
    expect(() => timeZoneFrom('Berlin')).toThrow('unknown time zone "Berlin"');
  });
});
