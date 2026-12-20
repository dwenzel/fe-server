/**
 * Unit tests for fingerprints of published documents
 */
import { describe, test, expect } from '@jest/globals';
import { fingerprintOf, publicationOf } from '../../../../src/services/content/fingerprint.js';

describe('Fingerprint', () => {
  test('is the same for identical content, whatever the order of keys', () => {
    const a = { id: 'x', data: { title: 'T', list: [1, { b: 2, a: 1 }] }, slots: { main: [] } };
    const b = { slots: { main: [] }, data: { list: [1, { a: 1, b: 2 }], title: 'T' }, id: 'x' };

    expect(fingerprintOf(a)).toBe(fingerprintOf(b));
    expect(fingerprintOf(a)).toMatch(/^sha256:[0-9a-f]{64}$/);
  });

  test('changes with the content, also with the order of a list', () => {
    const page = { id: 'x', data: { list: [1, 2] } };

    expect(fingerprintOf({ ...page, data: { list: [2, 1] } })).not.toBe(fingerprintOf(page));
    expect(fingerprintOf({ ...page, data: { list: [1, 2], title: '' } })).not.toBe(fingerprintOf(page));
  });

  test('a publication carries the time and the fingerprint', () => {
    const now = new Date('2026-12-20T12:00:00Z');
    expect(publicationOf({ id: 'x' }, now)).toEqual({ publishedAt: '2026-12-20T12:00:00.000Z', fingerprint: fingerprintOf({ id: 'x' }) });
  });
});
