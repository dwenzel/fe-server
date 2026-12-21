/**
 * Unit tests: email links in rendered documents are delivered encrypted, as TYPO3 does
 */
import { describe, test, expect } from '@jest/globals';
import { encryptMailto, protectEmailLinks } from '../../../../src/services/templates/email-protection.js';
import { checkEmailProtection, checkManifest } from '../../../../src/services/templates/template-set.js';

/** The decryption of TYPO3's frontend script, to check that tokens can be read back. */
function decrypt(token, vector) {
  return encryptMailto(token, -vector);
}

describe('encryptMailto', () => {
  test('matches the token TYPO3 renders in the contact box fixture', () => {
    expect(decrypt('nbjmup+lfjAa.v.h/psh', 1)).toBe('mailto:kei@z-u-g.org');
    expect(encryptMailto('mailto:kei@z-u-g.org', 1)).toBe('nbjmup+lfjAa.v.h/psh');
  });

  test('wraps within each range', () => {
    expect(encryptMailto('mailto:zz@example.org', 1)).toBe('nbjmup+aaAfybnqmf/psh');
    expect(encryptMailto('Z:', 1)).toBe('@+');
  });

  test('leaves other characters unchanged and can be reversed for every shift', () => {
    const address = 'mailto:Ann_Lee~1@example.org?subject=Hallo Welt';
    for (let shift = 1; shift <= 9; shift++) {
      expect(decrypt(encryptMailto(address, shift), shift)).toBe(address);
    }
    expect(encryptMailto('_~ ', 3)).toBe('_~ ');
  });
});

describe('protectEmailLinks', () => {
  const options = { shift: 1, at: '(at)' };

  test('contact box: href, token, vector, other attributes kept, address shown with replacement', () => {
    expect(protectEmailLinks('<p><a href="mailto:dev@example.org" class="c-link">dev@example.org</a></p>', options))
      .toBe('<p><a href="#" class="c-link" data-mailto-token="nbjmup+efwAfybnqmf/psh" data-mailto-vector="1">dev(at)example.org</a></p>');
  });

  test('replaces the last dot as well, keeping whitespace around the text', () => {
    expect(protectEmailLinks('<a href="mailto:info@example.org">\n  info@example.org\n</a>', { at: '(at)', lastDot: ' (dot) ' }))
      .toBe('<a href="#" data-mailto-token="nbjmup+jogpAfybnqmf/psh" data-mailto-vector="1">\n  info(at)example (dot) org\n</a>');
  });

  test('keeps link text that is not the address, also with markup inside', () => {
    expect(protectEmailLinks('<a href="mailto:a@b.de">write to <em>us</em></a>', options))
      .toBe('<a href="#" data-mailto-token="nbjmup+bAc/ef" data-mailto-vector="1">write to <em>us</em></a>');
  });

  test.each([
    ["single quotes", "<a class='x' href='mailto:a@b.de'>"],
    ['no quotes', '<a href=mailto:a@b.de class=x>'],
    ['upper case', '<A HREF="MAILTO:a@b.de" class="x">'],
    ['entity in the address', '<a href="mailto:a&#64;b.de" class="x">']
  ])('recognises %s', (_label, tag) => {
    const result = protectEmailLinks(`${tag}mail</a>`, options);
    expect(result).toMatch(/^<a href="#" (class=('x'|x|"x") )?data-mailto-token="[^"]+" data-mailto-vector="1">mail<\/a>$/);
    const token = result.match(/data-mailto-token="([^"]+)"/)[1];
    expect(decrypt(token, 1).toLowerCase()).toBe('mailto:a@b.de');
  });

  test('encrypts a query with the address and leaves the text when it is the address only', () => {
    const result = protectEmailLinks('<a href="mailto:a@b.de?subject=Hi&amp;body=x">a@b.de</a>', options);
    const token = result.match(/data-mailto-token="([^"]+)"/)[1];
    expect(decrypt(token.replace(/&amp;/g, '&'), 1)).toBe('mailto:a@b.de?subject=Hi&body=x');
    expect(result).toMatch(/>a\(at\)b\.de<\/a>$/);
  });

  test('copes with the stray quote of the dena contact box', () => {
    expect(protectEmailLinks('<a href="mailto:ada@example.org"\n   class="c-link"\n   ">\n ada@example.org\n</a>', options))
      .toBe('<a href="#" class="c-link" data-mailto-token="nbjmup+bebAfybnqmf/psh" data-mailto-vector="1">\n ada(at)example.org\n</a>');
  });

  test('replaces a token rendered by the template instead of doubling it', () => {
    expect(protectEmailLinks('<a href="mailto:a@b.de" data-mailto-token="old" data-mailto-vector="5">x</a>', options))
      .toBe('<a href="#" data-mailto-token="nbjmup+bAc/ef" data-mailto-vector="1">x</a>');
  });

  test('leaves scripts, styles, comments and other links alone', () => {
    const html = [
      '<script>const a = \'<a href="mailto:a@b.de">\';</script>',
      '<style>a[href^="mailto:"] { color: red }</style>',
      '<!-- <a href="mailto:a@b.de"> -->',
      '<a href="https://example.org">mailto:a@b.de</a>',
      '<abbr title="x">y</abbr>'
    ].join('');
    expect(protectEmailLinks(html, options)).toBe(html);
  });

  test('returns a document without links unchanged', () => {
    const html = '<html><body><p>Hello</p></body></html>';
    expect(protectEmailLinks(html, options)).toBe(html);
  });

  test('without replacements the link text stays as rendered', () => {
    expect(protectEmailLinks('<a href="mailto:a@b.de">a@b.de</a>', { shift: 2 }))
      .toBe('<a href="#" data-mailto-token="ocknvq,cBd0fg" data-mailto-vector="2">a@b.de</a>');
  });
});

describe('checkEmailProtection', () => {
  test('accepts an empty entry and a complete one', () => {
    expect(checkEmailProtection({})).toEqual([]);
    expect(checkEmailProtection({ shift: 9, at: '(at)', lastDot: '.' })).toEqual([]);
  });

  test.each([
    [{ shift: 0 }, 'manifest entry "emailProtection": shift must be an integer from 1 to 9'],
    [{ shift: 1.5 }, 'manifest entry "emailProtection": shift must be an integer from 1 to 9'],
    [{ at: 1 }, 'manifest entry "emailProtection": at must be text'],
    [{ lastDot: null }, 'manifest entry "emailProtection": lastDot must be text'],
    [{ dot: '.' }, 'manifest entry "emailProtection" has the unknown key "dot"; known are shift, at, lastDot'],
    [true, 'manifest entry "emailProtection" must be an object']
  ])('rejects %j', (entry, problem) => {
    expect(checkEmailProtection(entry)).toEqual([problem]);
  });

  test('a manifest reports the problems of its entry; the entry is optional', () => {
    const manifest = { name: 'n', version: '1', language: 'handlebars', publicPath: '/assets', styles: [], scripts: [], shell: '@shell', shared: [] };
    expect(checkManifest(manifest)).toEqual([]);
    expect(checkManifest({ ...manifest, emailProtection: { shift: 1, at: '(at)' } })).toEqual([]);
    expect(checkManifest({ ...manifest, emailProtection: { shift: 10 } })).toEqual(['manifest entry "emailProtection": shift must be an integer from 1 to 9']);
  });
});
