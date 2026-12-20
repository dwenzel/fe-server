/**
 * Tests for rendering the item tree of a page with a template set
 */
import { describe, test, expect } from '@jest/globals';
import { HandlebarsSetRenderer } from '../../../../src/services/templates/handlebars-set-renderer.js';
import { TreeRenderer } from '../../../../src/services/templates/tree-renderer.js';
import { TypeRegistry } from '../../../../src/services/types/type-registry.js';

const types = new TypeRegistry([
  { name: 'default', kind: 'page', slots: { main: { key: 'mainContent' } }, template: '@page' },
  { name: 'text', kind: 'item', template: '@text--plain' },
  { name: 'columns', kind: 'item', slots: { left: { key: 'columnLeft', as: 'list', entryKey: 'renderedContent' }, right: { as: 'list' } }, template: '@columns' },
  { name: 'box', kind: 'item', slots: { inner: {} }, template: '@box' },
  {
    name: 'accordion',
    kind: 'item',
    slots: { panels: { key: 'items', as: 'list', entryKey: 'renderedContent', entryData: { label: 'data.header', open: 'data.state.open', kind: 'type', anchor: 'id' } } },
    template: '@accordion'
  },
  { name: 'widget', kind: 'item', delivery: 'data' },
  {
    name: 'list',
    kind: 'item',
    schema: { type: 'object', properties: { headline: { type: 'string' }, entries: { $ref: 'selection' } } },
    template: '@list'
  }
]);

const templates = new HandlebarsSetRenderer(new Map(Object.entries({
  '@page': '<main>{{mainContent}}</main>',
  '@text': '<p>{{text}}</p>',
  '@columns': '<div class="l">{{#each columnLeft}}<i>{{renderedContent}}</i>{{/each}}</div><div class="r">{{#each right}}<i>{{markup}}</i>{{/each}}</div>',
  '@box': '<section>{{{inner}}}</section>',
  '@accordion': '{{#each items}}<details id="{{anchor}}" data-kind="{{kind}}"{{#if open}} open{{/if}}><summary>{{#if label}}{{label}}{{else}}-{{/if}}</summary>{{renderedContent}}</details>{{/each}}',
  '@list': '<h2>{{headline}}</h2><ul>{{#each entries}}<li data-id="{{id}}" data-type="{{type}}">{{#if path}}<a href="{{path}}">{{metadata.title}}</a>{{else}}{{render "@text" data}}{{/if}}</li>{{else}}<li>none</li>{{/each}}</ul>'
})));

const renderer = new TreeRenderer(templates, types);
const text = (value) => ({ id: value, type: 'text', data: { text: value } });

describe('TreeRenderer', () => {
  test('a page template receives the markup of the items in its slot under the bound key, in order', () => {
    const page = { id: 'p', type: 'default', data: {}, slots: { main: [text('one'), text('two')] } };

    expect(renderer.renderPage(page)).toBe('<main><p>one</p><p>two</p></main>');
  });

  test('a slot bound as list gives one entry per child holding its markup', () => {
    const item = { id: 'c', type: 'columns', data: {}, slots: { left: [text('a'), text('b'), text('c')], right: [text('d')] } };

    expect(renderer.renderItem(item)).toBe('<div class="l"><i><p>a</p></i><i><p>b</p></i><i><p>c</p></i></div><div class="r"><i><p>d</p></i></div>');
  });

  test('an empty or missing slot gives an empty string or an empty list', () => {
    const page = { id: 'p', type: 'default', data: {}, slots: { main: [{ id: 'c', type: 'columns', data: {}, slots: {} }] } };

    expect(renderer.renderPage(page)).toBe('<main><div class="l"></div><div class="r"></div></main>');
    expect(renderer.renderPage({ id: 'p', data: {}, slots: {} })).toBe('<main></main>');
  });

  test('renders from the leaves upward; nested markup is not escaped', () => {
    const page = { id: 'p', type: 'default', data: {}, slots: { main: [{ id: 'b', type: 'box', data: {}, slots: { inner: [{ id: 'b2', type: 'box', data: {}, slots: { inner: [text('deep')] } }] } }] } };

    expect(renderer.renderPage(page)).toBe('<main><section><section><p>deep</p></section></section></main>');
  });

  test('items delivered as data, and items of an undefined type, produce no markup', () => {
    const page = { id: 'p', type: 'default', data: {}, slots: { main: [text('a'), { id: 'w', type: 'widget', data: {} }, { id: 'x', type: 'gone', data: {} }, text('b')] } };

    expect(renderer.renderPage(page)).toBe('<main><p>a</p><p>b</p></main>');
    expect(renderer.renderItem({ id: 'w', type: 'widget', data: {} })).toBe('');
  });

  test('text in the data is escaped', () => {
    expect(renderer.renderItem(text('<b>x</b>'))).toBe('<p>&lt;b&gt;x&lt;/b&gt;</p>');
  });

  test('a type definition with an invalid slot binding is rejected', () => {
    expect(() => new TypeRegistry([{ name: 'bad', kind: 'item', slots: { a: { as: 'html', entryKey: 'x' } } }]))
      .toThrow(/slot a: as must be one of: markup, list.*slot a: entryKey applies only to a slot bound as list/s);
  });

  describe('values of children in list entries', () => {
    const panel = (id, data) => ({ id, type: 'text', data: { text: id, ...data } });

    test('each entry holds the named values of its child beside the markup, leaving out missing values', () => {
      const item = {
        id: 'acc',
        type: 'accordion',
        data: {},
        slots: { panels: [panel('one', { header: 'First', state: { open: true } }), { id: 'w', type: 'widget', data: { header: 'Data' } }, panel('two', {})] }
      };

      expect(renderer.renderItem(item)).toBe(
        '<details id="one" data-kind="text" open><summary>First</summary><p>one</p></details>' +
        '<details id="two" data-kind="text"><summary>-</summary><p>two</p></details>'
      );
    });

    test('a value is escaped like other data', () => {
      const item = { id: 'acc', type: 'accordion', data: {}, slots: { panels: [panel('one', { header: '<b>x</b>' })] } };

      expect(renderer.renderItem(item)).toContain('<summary>&lt;b&gt;x&lt;/b&gt;</summary>');
    });

    test.each([
      [{ as: 'markup', entryData: { label: 'data.header' } }, 'slot a: entryData applies only to a slot bound as list'],
      [{ as: 'list', entryData: ['data.header'] }, 'slot a: entryData must be an object of entry keys and paths'],
      [{ as: 'list', entryData: { '': 'data.header' } }, 'slot a: entryData keys must be non-empty'],
      [{ as: 'list', entryData: { markup: 'data.header' } }, 'slot a: entryData key markup is the entry key'],
      [{ as: 'list', entryKey: 'html', entryData: { html: 'id' } }, 'slot a: entryData key html is the entry key'],
      [{ as: 'list', entryData: { label: 'name' } }, 'slot a: entryData label: path must be id, type, or data followed by property names'],
      [{ as: 'list', entryData: { label: 'data.' } }, 'slot a: entryData label: path must be id, type, or data followed by property names'],
      [{ as: 'list', entryData: { label: 3 } }, 'slot a: entryData label: path must be id, type, or data followed by property names']
    ])('rejects the binding %j', (binding, message) => {
      expect(() => new TypeRegistry([{ name: 'bad', kind: 'item', slots: { a: binding } }])).toThrow(message);
    });

    test('accepts paths to id, type, data and nested data', () => {
      expect(() => new TypeRegistry([{ name: 'ok', kind: 'item', slots: { a: { as: 'list', entryData: { a: 'id', b: 'type', c: 'data', d: 'data.x.y' } } } }])).not.toThrow();
    });
  });

  describe('selections', () => {
    const selection = { pick: 'items', type: 'text' };

    test('the template receives the picked items in order with id, type and data, in place of the selection', () => {
      const list = {
        id: 'l', type: 'list', data: { headline: 'Latest', entries: selection },
        selected: { entries: { total: 2, entries: [{ ...text('first'), slots: {} }, text('second')] } }
      };

      expect(renderer.renderItem(list)).toBe('<h2>Latest</h2><ul><li data-id="first" data-type="text"><p>first</p></li><li data-id="second" data-type="text"><p>second</p></li></ul>');
    });

    test('picked pages carry their metadata and path', () => {
      const list = {
        id: 'l', type: 'list', data: { headline: 'Pages', entries: { pick: 'pages' } },
        selected: { entries: { total: 1, entries: [{ id: 'p1', type: 'default', data: {}, metadata: { title: 'About' }, path: '/about' }] } }
      };

      expect(renderer.renderItem(list)).toBe('<h2>Pages</h2><ul><li data-id="p1" data-type="default"><a href="/about">About</a></li></ul>');
    });

    test('a selection that picks nothing gives an empty list', () => {
      const empty = { id: 'l', type: 'list', data: { headline: 'Latest', entries: selection }, selected: { entries: { total: 0, entries: [] } } };
      const unresolved = { id: 'l', type: 'list', data: { headline: 'Latest', entries: selection } };

      expect(renderer.renderItem(empty)).toBe('<h2>Latest</h2><ul><li>none</li></ul>');
      expect(renderer.renderItem(unresolved)).toBe('<h2>Latest</h2><ul><li>none</li></ul>');
    });
  });
});
