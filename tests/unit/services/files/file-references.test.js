/**
 * Unit tests for finding references to managed files in documents
 */
import { describe, test, expect } from '@jest/globals';
import { digestsIn, fileDigestsOfJson, fileReferences, missingFileViolations } from '../../../../src/services/files/file-references.js';

const A = 'a'.repeat(64);
const B = 'b'.repeat(64);

describe('File references', () => {
  test('finds managed file addresses in strings, with the location of the string', () => {
    const document = {
      data: { src: `/files/${A}/x.jpg`, 'a/b': [`/files/${B}/doc.pdf`], short: '/files/abc/x.jpg', elsewhere: `https://cdn.example.org/files/${A}/x.jpg` },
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

  test('finds addresses inside rich text, srcset and CSS, each file once per string', () => {
    const body = `<p>See <a href="/files/${A}/report.pdf">the report</a> and <img src='/files/${B}/x.png' srcset="/files/${B}/x.png 1x,/files/${A}/y.png 2x"></p>`;

    expect(digestsIn(body)).toEqual([A, B]);
    expect(digestsIn(`background: url(/files/${A}/bg.jpg)`)).toEqual([A]);
    expect(digestsIn(`see /files/${A}/x.jpg`)).toEqual([A]);
    expect(digestsIn(`https://example.org/files/${A}/x.jpg or x/files/${B}/y`)).toEqual([]);
    expect(JSON.parse(fileDigestsOfJson(JSON.stringify({ body, again: `/files/${A}/z` })))).toEqual([A, B]);
    expect(fileDigestsOfJson('not json')).toBe('[]');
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
