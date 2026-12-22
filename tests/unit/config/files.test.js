/**
 * Unit tests for the settings of managed files
 */
import path from 'path';
import { describe, test, expect } from '@jest/globals';
import { filesFrom, FilesConfigurationError, DEFAULT_FILE_TYPES } from '../../../src/config/files.js';

describe('File settings', () => {
  test('without settings: files next to the content database, 100 MB, the default types and 7 days', () => {
    const settings = filesFrom({}, '/srv/content/content.sqlite');

    expect(settings.directory).toBe('/srv/content/files');
    expect(filesFrom({}, ':memory:').directory).toBe(path.resolve('data/files'));
    expect(settings.maxSize).toBe(100 * 1024 * 1024);
    expect([...settings.types]).toEqual(DEFAULT_FILE_TYPES);
    expect(settings.retention).toBe(7 * 24 * 60 * 60 * 1000);
  });

  test('reads the settings', () => {
    const settings = filesFrom({ FILES_DIRECTORY: '/srv/files', FILE_MAX_SIZE: '2', FILE_TYPES: 'image/jpeg, Application/PDF', FILE_RETENTION: '30' });

    expect(settings).toEqual({ directory: '/srv/files', maxSize: 2 * 1024 * 1024, types: new Set(['image/jpeg', 'application/pdf']), retention: 30 * 24 * 60 * 60 * 1000 });
  });

  test('refuses numbers that are not positive whole numbers, naming the setting', () => {
    for (const setting of ['FILE_MAX_SIZE', 'FILE_RETENTION']) {
      for (const value of ['0', '-1', '1.5', 'soon']) {
        expect(() => filesFrom({ [setting]: value })).toThrow(FilesConfigurationError);
        expect(() => filesFrom({ [setting]: value })).toThrow(`${setting}: "${value}" is not a positive whole number`);
      }
    }
  });

  test('refuses media types that are not of the form type/subtype', () => {
    for (const value of ['jpeg', 'image/', 'image/jpeg,text plain', ' , ']) {
      expect(() => filesFrom({ FILE_TYPES: value })).toThrow(/^FILE_TYPES: /);
    }
  });
});
