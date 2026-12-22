/**
 * Unit tests for finding references to managed files in documents
 */
import { describe, test, expect } from '@jest/globals';
import { fileReferences, missingFileViolations } from '../../../../src/services/files/file-references.js';

const A = 'a'.repeat(64);
const B = 'b'.repeat(64);

describe('File references', () => {
  test('finds strings that begin with a managed file address, with their location', () => {
    const document = {
      data: { src: `/files/${A}/x.jpg`, 'a/b': [`/files/${B}/doc.pdf`, `see /files/${A}/x.jpg`], short: '/files/abc/x.jpg' },
      slots: { main: [{ data: { href: `/files/${A}/x.jpg?download` } }] },
      count: 3,
      none: null
    };

    expect(fileReferences(document)).toEqual([
      { digest: A, location: '/data/src' },
      { digest: B, location: '/data/a~1b/0' },
      { digest: A, location: '/slots/main/0/data/href' }
    ]);
  });

  test('a violation for each reference to a file the store does not hold', () => {
    const store = { missing: digests => [...new Set(digests)].filter(digest => digest !== A) };
    const document = { one: `/files/${A}/x.jpg`, two: `/files/${B}/y.pdf`, three: `/files/${B}/z.pdf` };

    expect(missingFileViolations(document, store)).toEqual([
      { location: '/two', message: `file ${B} is not held by the server; upload it before the document` },
      { location: '/three', message: `file ${B} is not held by the server; upload it before the document` }
    ]);
    expect(missingFileViolations(document, null)).toEqual([]);
  });
});
