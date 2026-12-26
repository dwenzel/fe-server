/**
 * Inline scripts of rendered pages, their hashes, and the policy of a page.
 */
import { describe, test, expect } from '@jest/globals';
import { inlineScriptsOf, hashSourceOf, pagePolicyOf } from '../../../src/services/content-security-policy.js';

describe('Content Security Policy of pages', () => {
  describe('inline scripts', () => {
    test('finds the content of scripts without src, exactly as written', () => {
      const html = '<head><script>a()</script><script src="/x.js"></script></head>'
        + '<body><SCRIPT type="module">\n  b();\n</SCRIPT><script defer\nsrc=/y.js></script>'
        + '<script type="application/ld+json">{"@type":"Thing"}</script></body>';
      expect(inlineScriptsOf(html)).toEqual(['a()', '\n  b();\n', '{"@type":"Thing"}']);
    });

    test('reads attributes with quoted values that hold > or src', () => {
      const html = '<script data-x="a > b" data-src=\'src\'>c()</script><script data-y="x" SRC="/z.js"></script>';
      expect(inlineScriptsOf(html)).toEqual(['c()']);
    });

    test('ends a script at the first </script, whatever the case, and keeps <!-- in it', () => {
      expect(inlineScriptsOf('<script>if (a <!-- b) {}</ScRiPt ><p>x</p><script>d()</script>'))
        .toEqual(['if (a <!-- b) {}', 'd()']);
    });

    test('skips scripts in comments and elements that only start with script', () => {
      expect(inlineScriptsOf('<!-- <script>old()</script> --><scripts>x</scripts><script>new()</script>')).toEqual(['new()']);
    });

    test('takes an empty script and an unclosed one', () => {
      expect(inlineScriptsOf('<script></script><script>tail()')).toEqual(['', 'tail()']);
    });

    test('none in a page without scripts', () => {
      expect(inlineScriptsOf('<p>text</p>')).toEqual([]);
    });
  });

  describe('hashes', () => {
    test('SHA-256 in base64 over the UTF-8 bytes, as browsers compute it', () => {
      // The example of the CSP documentation on MDN
      expect(hashSourceOf('alert(\'Hello, world.\');')).toBe('\'sha256-qznLcsROx4GACP2dm0UCKCzCG+HiZ1guq6ZZDob/Tng=\'');
      // Leading newline, <!-- and non-ASCII text are part of the hashed content
      expect(hashSourceOf('\nwindow.a = 1;')).not.toBe(hashSourceOf('window.a = 1;'));
      expect(hashSourceOf('var s = "Grüße";')).toBe('\'sha256-PRHwtfOzhR37ArzdC2eBwFeAg01/WM/Hz14w1YeAISE=\'');
    });
  });

  describe('policy of a page', () => {
    const declared = { 'default-src': ['\'self\''], 'frame-src': ['https://video.example.org'] };

    test('the declared directives in their order, without hashes when the page has no inline script', () => {
      expect(pagePolicyOf(declared, '<p>x</p>')).toBe('default-src \'self\'; frame-src https://video.example.org');
      expect(pagePolicyOf({ ...declared, 'script-src': ['\'self\''] }, '<p>x</p>'))
        .toBe('default-src \'self\'; frame-src https://video.example.org; script-src \'self\'');
    });

    test('adds the hashes to script-src', () => {
      const policy = pagePolicyOf({ 'script-src': ['\'self\'', 'https://cdn.example.org'] }, '<script>a()</script><script>b()</script><script>a()</script>');
      expect(policy).toBe(`script-src 'self' https://cdn.example.org ${hashSourceOf('a()')} ${hashSourceOf('b()')}`);
    });

    test('creates script-src from default-src when it is not declared', () => {
      expect(pagePolicyOf(declared, '<script>a()</script>'))
        .toBe(`default-src 'self'; frame-src https://video.example.org; script-src 'self' ${hashSourceOf('a()')}`);
    });

    test('adds no script-src when neither script-src nor default-src is declared', () => {
      expect(pagePolicyOf({ 'frame-src': ['https://video.example.org'] }, '<script>a()</script>')).toBe('frame-src https://video.example.org');
    });

    test('adds the hashes to script-src-elem too, which browsers prefer for script elements', () => {
      expect(pagePolicyOf({ 'script-src': ['\'self\''], 'script-src-elem': ['\'self\''] }, '<script>a()</script>'))
        .toBe(`script-src 'self' ${hashSourceOf('a()')}; script-src-elem 'self' ${hashSourceOf('a()')}`);
    });

    test('each page carries the hashes of its own scripts', () => {
      const one = pagePolicyOf(declared, '<script>var page = "one";</script>');
      const two = pagePolicyOf(declared, '<script>var page = "two";</script>');
      expect(one).toContain(hashSourceOf('var page = "one";'));
      expect(two).toContain(hashSourceOf('var page = "two";'));
      expect(two).not.toContain(hashSourceOf('var page = "one";'));
    });

    test('names the report target last, and leaves the declaration unchanged', () => {
      const before = JSON.stringify(declared);
      expect(pagePolicyOf(declared, '<script>a()</script>', 'https://reports.example.org/csp'))
        .toMatch(/; report-uri https:\/\/reports\.example\.org\/csp$/);
      expect(JSON.stringify(declared)).toBe(before);
    });
  });
});
