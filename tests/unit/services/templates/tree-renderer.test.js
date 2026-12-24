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

    test('accepts a base of data or nested data and dotted entry keys', () => {
      expect(() => new TypeRegistry([{ name: 'ok', kind: 'item', slots: { a: { as: 'list', entryBase: 'data', entryData: { 'meta.kind': 'type' } }, b: { as: 'list', entryBase: 'data.card' } } }])).not.toThrow();
    });

    test.each([
      [{ as: 'markup', entryBase: 'data' }, 'slot a: entryBase applies only to a slot bound as list'],
      [{ entryBase: 'data' }, 'slot a: entryBase applies only to a slot bound as list'],
      [{ as: 'list', entryBase: 'id' }, 'slot a: entryBase must be data or data followed by property names'],
      [{ as: 'list', entryBase: 'data.' }, 'slot a: entryBase must be data or data followed by property names'],
      [{ as: 'list', entryBase: 3 }, 'slot a: entryBase must be data or data followed by property names'],
      [{ as: 'list', entryData: { 'a..b': 'id' } }, 'slot a: entryData key a..b must be property names separated by dots'],
      [{ as: 'list', entryData: { 'x.__proto__': 'id' } }, 'slot a: entryData key x.__proto__ must be property names separated by dots']
    ])('rejects the base or key in %j', (binding, message) => {
      expect(() => new TypeRegistry([{ name: 'bad', kind: 'item', slots: { a: binding } }])).toThrow(message);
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

  describe('bound selections', () => {
    const pageEntry = (id, data, extra = {}) => ({ id, type: 'article', data, metadata: { title: id.toUpperCase() }, path: `/${id}`, ...extra });
    const teaserData = (headline, more = {}) => ({ teaser: { headline, picture: { src: `${headline}.jpg` }, docType: 'News', ...more }, title: `Title ${headline}` });
    const listSchema = { type: 'object', properties: { headline: { type: 'string' }, entries: { $ref: 'selection' } } };
    const boundTypes = new TypeRegistry([
      { name: 'renamed', kind: 'item', schema: listSchema, selections: { entries: { key: 'records' } }, template: '@records' },
      {
        name: 'teasers',
        kind: 'item',
        schema: listSchema,
        selections: { entries: { key: 'records', entryBase: 'data.teaser', entryData: { url: 'path', 'kicker.docType': 'data.teaser.docType', 'kicker.title': 'metadata.title' } } },
        template: '@records'
      },
      { name: 'one', kind: 'item', schema: { type: 'object', properties: { picked: { $ref: 'selection' } } }, selections: { picked: { key: 'project', as: 'one', entryBase: 'data.teaser' } }, template: '@project' },
      { name: 'one-same-key', kind: 'item', schema: { type: 'object', properties: { picked: { $ref: 'selection' } } }, selections: { picked: { as: 'one' } }, template: '@project' },
      { name: 'over-base', kind: 'item', schema: listSchema, selections: { entries: { entryBase: 'data.teaser', entryData: { headline: 'data.title', subtitle: 'data.subtitle', 'event.top': 'data.top' } } }, template: '@records' },
      { name: 'derived-teasers', kind: 'item', base: 'teasers' },
      { name: 'contacts', kind: 'item', slots: { contacts: { as: 'list', entryBase: 'data', entryKey: 'renderedContent', entryData: { 'meta.kind': 'type' } } }, template: '@contacts' },
      { name: 'contact', kind: 'item', template: '@contact' },
      { name: 'odd', kind: 'item', slots: { list: { as: 'list', entryBase: 'data', entryKey: 'name' } }, template: '@contacts' }
    ]);
    const boundTemplates = new HandlebarsSetRenderer(new Map(Object.entries({
      '@records': '{{#each records}}<a href="{{url}}">{{headline}}</a>{{/each}}',
      '@project': '{{#if project}}{{project.headline}}{{else}}none{{/if}}',
      '@contacts': '{{#each contacts}}<li>{{name}}: {{renderedContent}}</li>{{/each}}',
      '@contact': '<b>{{name}}</b>'
    })));
    const bound = new TreeRenderer(boundTemplates, boundTypes);
    const contextOf = (node) => bound.contextOf(boundTypes.get('item', node.type), node, null, {});
    const listOf = (type, picked) => ({
      id: 'l', type, data: { headline: 'H', entries: { pick: 'pages', type: 'article' } },
      selected: { entries: { total: picked.length, entries: picked } }
    });

    test('a key hands the entries over under that key and not under the property name', () => {
      const context = contextOf(listOf('renamed', [pageEntry('a', { x: 1 }), pageEntry('b', {}), pageEntry('c', {})]));

      expect(context.records.map(entry => entry.id)).toEqual(['a', 'b', 'c']);
      expect(context.records[0]).toEqual({ id: 'a', type: 'article', data: { x: 1 }, metadata: { title: 'A' }, path: '/a' });
      expect(context).not.toHaveProperty('entries');
    });

    test('the form one hands over the first entry as an object', () => {
      const node = { id: 't', type: 'one', data: { picked: { pick: 'pages', ids: ['a'] } }, selected: { picked: { total: 1, entries: [pageEntry('a', teaserData('Alpha'))] } } };

      expect(contextOf(node).project).toEqual({ headline: 'Alpha', picture: { src: 'Alpha.jpg' }, docType: 'News' });
      expect(contextOf(node)).not.toHaveProperty('picked');
      expect(bound.renderItem(node)).toBe('Alpha');
    });

    test('the form one leaves the key out when nothing is picked', () => {
      const empty = { id: 't', type: 'one', data: { picked: { pick: 'pages', ids: ['a'] } }, selected: { picked: { total: 0, entries: [] } } };
      const sameKey = { id: 't', type: 'one-same-key', data: { picked: { pick: 'pages', ids: ['a'] } } };

      expect(contextOf(empty)).not.toHaveProperty('project');
      expect(contextOf(empty)).not.toHaveProperty('picked');
      expect(contextOf(sameKey)).not.toHaveProperty('picked');
      expect(bound.renderItem(empty)).toBe('none');
    });

    test('entries start from the base and get the entry values, also at nested keys', () => {
      const context = contextOf(listOf('teasers', [pageEntry('a', teaserData('Alpha'))]));

      expect(context.records).toEqual([{
        headline: 'Alpha', picture: { src: 'Alpha.jpg' }, docType: 'News', url: '/a', kicker: { docType: 'News', title: 'A' }
      }]);
      expect(bound.renderItem(listOf('teasers', [pageEntry('a', teaserData('Alpha')), pageEntry('b', teaserData('Beta'))])))
        .toBe('<a href="/a">Alpha</a><a href="/b">Beta</a>');
    });

    test('values the picked entry lacks are left out; a missing or non-object base gives the entry values only', () => {
      const context = contextOf(listOf('teasers', [
        pageEntry('a', { teaser: 'text' }),
        { id: 'i', type: 'note', data: {} }
      ]));

      expect(context.records).toEqual([{ url: '/a', kicker: { title: 'A' } }, {}]);
    });

    test('entry values are set over the base, nested ones into a copy of the base object', () => {
      const data = { teaser: { headline: 'Teaser', event: { start: '2027-03-01' } }, title: 'Title', top: true };
      const context = contextOf(listOf('over-base', [pageEntry('a', data)]));

      expect(context.entries).toEqual([{ headline: 'Title', event: { start: '2027-03-01', top: true } }]);
      expect(data.teaser).toEqual({ headline: 'Teaser', event: { start: '2027-03-01' } });
    });

    test('a derived type uses the bindings of its base', () => {
      expect(contextOf(listOf('derived-teasers', [pageEntry('a', teaserData('Alpha'))])).records[0].url).toBe('/a');
    });

    test('a list slot entry starts from the child data, with the markup and dotted entry values set over it', () => {
      const node = {
        id: 'cl', type: 'contacts', data: {},
        slots: { contacts: [{ id: 'c1', type: 'contact', data: { name: 'Ann', email: 'a@example.org' } }, { id: 'c2', type: 'contact', data: { name: 'Bob' } }] }
      };
      const context = contextOf(node);

      expect(context.contacts.map(({ renderedContent, ...rest }) => ({ ...rest, markup: String(renderedContent) }))).toEqual([
        { name: 'Ann', email: 'a@example.org', meta: { kind: 'contact' }, markup: '<b>Ann</b>' },
        { name: 'Bob', meta: { kind: 'contact' }, markup: '<b>Bob</b>' }
      ]);
      expect(bound.renderItem(node)).toBe('<li>Ann: <b>Ann</b></li><li>Bob: <b>Bob</b></li>');
    });

    test('the markup wins over a base value under the entry key', () => {
      const node = { id: 'o', type: 'odd', data: {}, slots: { list: [{ id: 'c1', type: 'contact', data: { name: 'Ann' } }] } };

      expect(String(contextOf(node).list[0].name)).toBe('<b>Ann</b>');
    });

    test('a selection without a binding keeps its entries', () => {
      const context = renderer.contextOf(types.get('item', 'list'), {
        id: 'l', type: 'list', data: { entries: { pick: 'items', type: 'text' } },
        selected: { entries: { total: 1, entries: [text('x')] } }
      }, null, {});

      expect(context.entries).toEqual([{ id: 'x', type: 'text', data: { text: 'x' } }]);
    });
  });
});
