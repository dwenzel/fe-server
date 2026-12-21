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

  describe('render helper', () => {
    const templates = {
      '@headline': '<h2>{{text}}</h2>',
      '@hint': '<p class="hint">{{text}}</p>',
      '@header': '<header>{{title}}|{{subtitle}}</header>'
    };

    test('renders a template with the context passed', () => {
      const output = renderer({ ...templates, '@page': '{{render "@headline" headline}}' })
        .render('@page', { headline: { text: 'News' } });

      expect(output).toBe('<h2>News</h2>');
    });

    test('without a context and without a value under the handle, renders with an empty context', () => {
      const output = renderer({ ...templates, '@page': '[{{render "@hint"}}]' }).render('@page', {}, { root: {} });

      expect(output).toBe('[<p class="hint"></p>]');
    });

    test('without a context, or with an empty one, uses the value under the handle in the page data', () => {
      const root = { '@hint': { text: 'From the page' } };
      const output = renderer({ ...templates, '@page': '{{render "@hint"}}{{render "@hint" empty}}' })
        .render('@page', { empty: {} }, { root });

      expect(output).toBe('<p class="hint">From the page</p><p class="hint">From the page</p>');
    });

    test('with merge, lays the passed context over the value in the page data', () => {
      const root = { '@header': { title: 'Stored', subtitle: 'kept' } };
      const output = renderer({ ...templates, '@page': '{{render "@header" override merge=true}}|{{render "@header" override}}' })
        .render('@page', { override: { title: 'Passed' } }, { root });

      expect(output).toBe('<header>Passed|kept</header>|<header>Passed|</header>');
    });

    test('ignores a variant suffix, in render and in partials', () => {
      const output = renderer({ ...templates, '@page': '{{render "@headline--large" h}}{{> @headline--small text="b"}}' })
        .render('@page', { h: { text: 'a' } });

      expect(output).toBe('<h2>a</h2><h2>b</h2>');
    });

    test('does not escape the markup it returns, and fails naming an unknown handle', () => {
      const r = renderer({ ...templates, '@page': '<div>{{render "@headline" h}}</div>', '@broken': '{{render "@missing"}}' });

      expect(r.render('@page', { h: { text: 'x' } })).toBe('<div><h2>x</h2></div>');
      expect(() => r.render('@broken')).toThrow('The template @missing does not exist in the template set');
    });

    test('a template reached by render can render further templates with the page data', () => {
      const root = { '@hint': { text: 'deep' } };
      const output = renderer({ ...templates, '@box': '<div>{{render "@hint"}}</div>', '@page': '{{render "@box" box}}' })
        .render('@page', { box: { any: 1 } }, { root });

      expect(output).toBe('<div><p class="hint">deep</p></div>');
    });
  });

  describe('shared data', () => {
    const shared = { lang: { more: 'Read more', close: 'Close' } };

    test('is available three levels deep without being passed down', () => {
      const output = renderer({
        '@page': '{{> @list items=entries}}',
        '@list': '<ul>{{#each items}}{{render "@teaser" this}}{{/each}}</ul>',
        '@teaser': '<li>{{title}} {{> @link href=href}}</li>',
        '@link': '<a href="{{href}}">{{lang.more}}</a>'
      }).render('@page', { entries: [{ title: 'One', href: '/one' }] }, { shared });

      expect(output).toBe('<ul><li>One <a href="/one">Read more</a></li></ul>');
    });

    test('reaches layouts and their blocks', () => {
      const output = renderer({
        '@base': '<footer>{{lang.close}}</footer>{{#block "content"}}{{/block}}',
        '@page': '{{#extend "@base"}}{{#content "content"}}{{lang.more}}{{/content}}{{/extend}}'
      }).render('@page', {}, { shared });

      expect(output).toBe('<footer>Close</footer>Read more');
    });

    test('a value passed explicitly takes precedence', () => {
      const output = renderer({
        '@page': '{{> @link lang=own}}|{{render "@link" mine}}|{{> @link}}',
        '@link': '{{lang.more}}'
      }).render('@page', { own: { more: 'Own' }, mine: { lang: { more: 'Mine' } } }, { shared });

      expect(output).toBe('Own|Mine|Read more');
    });
  });

  describe('@locale', () => {
    test('a nested partial and a loop see the locale of the render; without one it is empty', () => {
      const templates = renderer({
        '@page': '<p>{{@locale}}</p>{{#each entries}}{{render "@entry" this}}{{/each}}',
        '@entry': '<i>{{name}} {{@locale}}</i>{{> @deep}}',
        '@deep': '<b>{{@locale}}</b>'
      });

      expect(templates.render('@page', { entries: [{ name: 'a' }] }, { locale: 'de-DE' })).toBe('<p>de-DE</p><i>a de-DE</i><b>de-DE</b>');
      expect(templates.render('@page', { entries: [{ name: 'a' }] })).toBe('<p></p><i>a </i><b></b>');
    });
  });
});
