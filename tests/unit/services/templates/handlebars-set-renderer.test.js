/**
 * Tests for rendering templates of a Handlebars template set
 */
import { describe, test, expect } from '@jest/globals';
import { HandlebarsSetRenderer } from '../../../../src/services/templates/handlebars-set-renderer.js';

const renderer = (templates) => new HandlebarsSetRenderer(new Map(Object.entries(templates)));

describe('HandlebarsSetRenderer', () => {
  describe('layouts', () => {
    const base = '<main>{{#block "content"}}default content{{/block}}</main><aside>{{#block "aside"}}default aside{{/block}}</aside>';

    test('a template extends a layout; a supplied block replaces the default, a block not supplied keeps it', () => {
      const output = renderer({
        '@base': base,
        '@page': '{{#extend "@base"}}{{#content "content"}}<h1>{{title}}</h1>{{/content}}{{/extend}}'
      }).render('@page', { title: 'Hello' });

      expect(output).toBe('<main><h1>Hello</h1></main><aside>default aside</aside>');
    });

    test('a layout can be extended through more than one level', () => {
      const output = renderer({
        '@base': base,
        '@two-columns': '{{#extend "@base"}}{{#content "aside"}}[{{#block "side"}}side{{/block}}]{{/content}}{{/extend}}',
        '@page': '{{#extend "@two-columns"}}{{#content "content"}}C{{/content}}{{#content "side"}}S{{/content}}{{/extend}}'
      }).render('@page');

      expect(output).toBe('<main>C</main><aside>[S]</aside>');
    });
  });

  test('a template includes another by handle', () => {
    const output = renderer({ '@text': '<p>{{text}}</p>', '@page': '{{> @text text="one"}}{{> "@text" text="two"}}' }).render('@page');

    expect(output).toBe('<p>one</p><p>two</p>');
  });

  test('offers the server helpers and no others', () => {
    const r = renderer({ '@x': '{{uppercase name}}', '@y': '{{unknownHelper name}}' });

    expect(r.render('@x', { name: 'abc' })).toBe('ABC');
    expect(() => r.render('@y', { name: 'abc' })).toThrow('Missing helper: "unknownHelper"');
  });

  test('builds from a prepared set', () => {
    const prepared = {
      handles: new Map([['@text', { file: '/s/templates/text.hbs' }]]),
      sources: new Map([['/s/templates/text.hbs', '<p>{{text}}</p>']])
    };

    expect(HandlebarsSetRenderer.fromPrepared(prepared).render('@text', { text: 'x' })).toBe('<p>x</p>');
  });
});
