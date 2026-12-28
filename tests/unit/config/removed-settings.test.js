/**
 * Unit tests: warnings for settings that are no longer read
 */
import { describe, test, expect } from '@jest/globals';
import { removedSettingWarnings, REMOVED_SETTINGS } from '../../../src/config/removed-settings.js';

describe('removedSettingWarnings', () => {
  test('warns about FILE_REDIRECTS when it is set', () => {
    expect(removedSettingWarnings({ FILE_REDIRECTS: '/fileadmin/=https://cms.example.org' })).toEqual([REMOVED_SETTINGS.FILE_REDIRECTS]);
    expect(REMOVED_SETTINGS.FILE_REDIRECTS).toMatch(/^FILE_REDIRECTS is no longer supported and is ignored/);
  });

  test('says nothing when it is absent or empty', () => {
    expect(removedSettingWarnings({})).toEqual([]);
    expect(removedSettingWarnings({ FILE_REDIRECTS: ' ' })).toEqual([]);
  });
});
