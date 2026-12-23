/**
 * Unit tests for the visible text of rich text
 */
import { describe, test, expect } from '@jest/globals';
import { plainText } from '../../../../src/services/search/plain-text.js';

describe('Plain text of rich text', () => {
  test('removes tags; inline elements join, block elements separate', () => {
    expect(plainText('<p>Heat <b>pumps</b></p>')).toBe('Heat pumps');
    expect(plainText('<p>Wind</p><p>Sun</p>')).toBe('Wind Sun');
    expect(plainText('Hydro<strong>gen</strong> line<br>break')).toBe('Hydrogen line break');
    expect(plainText('<ul><li>one</li><li>two</li></ul><table><tr><td>a</td><td>b</td></tr></table>')).toBe('one two a b');
  });

  test('handles nested markup and attributes with > in quotes', () => {
    const html = '<div class="text"><h2 title="a > b">Title</h2><div><p>First <a href="/x?a=1&amp;b=2" data-x=\'>\'>link</a> and <em>more</em></p></div></div>';
    expect(plainText(html)).toBe('Title First link and more');
  });

  test('decodes character references', () => {
    expect(plainText('Gr&uuml;&szlig;e &amp; W&#228;rme &#x2013; &Auml;nderung&nbsp;jetzt')).toBe('Grüße & Wärme – Änderung jetzt');
    expect(plainText('Energie&shy;wende')).toBe('Energiewende');
    expect(plainText('&unknown; stays')).toBe('&unknown; stays');
    expect(plainText('a &lt;b&gt; c')).toBe('a <b> c');
  });

  test('drops comments, scripts, styles and templates', () => {
    expect(plainText('<p>Before<!-- hidden <b>x</b> -->after</p><script>var a = "<p>no</p>";</script><style>p{}</style><template><p>t</p></template>end'))
      .toBe('Beforeafter end');
  });

  test('keeps a < that starts no tag and stops at a tag that does not end', () => {
    expect(plainText('1 < 2 and 3 > 2')).toBe('1 < 2 and 3 > 2');
    expect(plainText('text <p class="open')).toBe('text');
    expect(plainText('text <script>never closed')).toBe('text');
  });

  test('collapses white space and gives an empty text for anything but text', () => {
    expect(plainText('  a\n\n\tb  ')).toBe('a b');
    expect(plainText(undefined)).toBe('');
    expect(plainText(42)).toBe('');
    expect(plainText('')).toBe('');
  });
});
