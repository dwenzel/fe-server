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
  { name: 'widget', kind: 'item', delivery: 'data' }
]);

const templates = new HandlebarsSetRenderer(new Map(Object.entries({
  '@page': '<main>{{mainContent}}</main>',
  '@text': '<p>{{text}}</p>',
  '@columns': '<div class="l">{{#each columnLeft}}<i>{{renderedContent}}</i>{{/each}}</div><div class="r">{{#each right}}<i>{{markup}}</i>{{/each}}</div>',
  '@box': '<section>{{{inner}}}</section>'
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
});
