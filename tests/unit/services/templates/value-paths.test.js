/**
 * Unit tests for value paths: reading a value, checking a path for safe writing, writing at a path
 */
import { describe, test, expect } from '@jest/globals';
import { valueAt, setAt, isSafePath } from '../../../../src/services/templates/value-paths.js';

describe('valueAt', () => {
  test('reads nested values and gives undefined for a missing one', () => {
    const page = { data: { teaser: { headline: 'H' } } };
    expect(valueAt(page, 'data.teaser.headline')).toBe('H');
    expect(valueAt(page, 'data.teaser.text')).toBeUndefined();
    expect(valueAt(page, 'data.missing.headline')).toBeUndefined();
  });
});

describe('isSafePath', () => {
  test.each(['id', 'kicker.docType', 'data.teaser.event.top'])('accepts %s', path => {
    expect(isSafePath(path)).toBe(true);
  });

  test.each(['', 'a..b', '.a', 'a.', '__proto__', 'a.__proto__.b', 'constructor.prototype', 'x.prototype'])('rejects "%s"', path => {
    expect(isSafePath(path)).toBe(false);
  });

  test('rejects values that are not strings', () => {
    expect(isSafePath(undefined)).toBe(false);
    expect(isSafePath(3)).toBe(false);
  });
});

describe('setAt', () => {
  test('creates the objects on the way', () => {
    const target = {};
    setAt(target, 'kicker.docType', 'Press');
    expect(target).toEqual({ kicker: { docType: 'Press' } });
  });

  test('keeps objects already on the way', () => {
    const target = { kicker: { publicationDate: '2027-01-01' } };
    setAt(target, 'kicker.docType', 'Press');
    expect(target).toEqual({ kicker: { publicationDate: '2027-01-01', docType: 'Press' } });
  });

  test('replaces values on the way that are not objects', () => {
    const target = { kicker: 'text', other: null };
    setAt(target, 'kicker.docType', 'Press');
    setAt(target, 'other.value', 1);
    expect(target).toEqual({ kicker: { docType: 'Press' }, other: { value: 1 } });
  });

  test('writes a top-level key', () => {
    const target = { a: 1 };
    setAt(target, 'b', 2);
    expect(target).toEqual({ a: 1, b: 2 });
  });

  test('does not write a path that is not safe', () => {
    const target = {};
    setAt(target, '__proto__.polluted', true);
    setAt(target, 'a.constructor', true);
    expect(target).toEqual({});
    expect({}.polluted).toBeUndefined();
  });
});
