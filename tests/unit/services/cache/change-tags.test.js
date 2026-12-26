/**
 * Unit tests for the tags of a content write
 */
import { describe, test, expect } from '@jest/globals';
import { tagsOfChange } from '../../../../src/services/cache/change-tags.js';

const ROOT = 'r';
const page = {
  id: 'p',
  parent: ROOT,
  slug: 'about',
  type: 'article',
  name: 'About',
  metadata: { title: 'About us', description: 'old' },
  navigation: { title: 'About', position: 2 },
  data: { body: 'old', teaser: { subtitle: 'Sub' } }
};
const replaced = (changes, options) => tagsOfChange({ method: 'replacePage', args: [{ ...page, ...changes }, null], before: page }, options);
const sorted = result => ({ ...result, tags: [...result.tags].sort() });

const CONTENT = ['page:p', 'pages:*', 'pages:article'];
const NAVIGATION = [...CONTENT, 'nav:r', 'navpage:p'].sort();

describe('Tags of a content write', () => {
  test('a changed body: the page and the selections of its type', () => {
    expect(sorted(replaced({ data: { body: 'new', teaser: { subtitle: 'Sub' } } }))).toEqual({ all: false, tags: CONTENT });
    expect(sorted(replaced({ metadata: { title: 'About us', description: 'new' } }))).toEqual({ all: false, tags: CONTENT });
  });

  test.each([
    ['menu title', { navigation: { title: 'About Us', position: 2 } }],
    ['position', { navigation: { title: 'About', position: 3 } }],
    ['hidden flag', { navigation: { title: 'About', position: 2, hidden: true } }],
    ['section flag', { navigation: { title: 'About', position: 2, section: true } }],
    ['page name, used as menu title', { name: 'About Us' }],
    ['page title, used as menu title', { metadata: { title: 'About', description: 'old' } }]
  ])('a changed %s also reaches the menus that show the page', (name, changes) => {
    expect(sorted(replaced(changes))).toEqual({ all: false, tags: NAVIGATION });
  });

  test('a changed value that the menus put into their entries counts as navigation', () => {
    const changes = { data: { body: 'old', teaser: { subtitle: 'New' } } };
    expect(sorted(replaced(changes, { valuePaths: ['data.teaser.subtitle'] }))).toEqual({ all: false, tags: NAVIGATION });
    expect(sorted(replaced(changes))).toEqual({ all: false, tags: CONTENT });
  });

  test('a changed type reaches the selections of the old and the new type', () => {
    expect(replaced({ type: 'news' }).tags).toEqual(expect.arrayContaining(['pages:article', 'pages:news', 'navpage:p']));
  });

  test.each([
    ['address segment', { slug: 'about-us' }],
    ['parent', { parent: 'other' }],
    ['root flag', { isRoot: true }],
    ['locale', { locale: 'en-GB' }]
  ])('a changed %s changes the tree: everything', (name, changes) => {
    expect(replaced(changes)).toEqual({ all: true, tags: [] });
  });

  test('a changed translationOf reaches the languages menus of the group left and the group joined', () => {
    expect(sorted(replaced({ translationOf: 'g' })).tags).toEqual(expect.arrayContaining(['group:p', 'group:g']));
    const moved = tagsOfChange({ method: 'replacePage', args: [{ ...page, translationOf: 'h' }, null], before: { ...page, translationOf: 'g' } });
    expect(moved.all).toBe(false);
    expect(moved.tags).toEqual(expect.arrayContaining(['group:g', 'group:h']));
    expect(replaced({ name: page.name }).tags.filter(tag => tag.startsWith('group:'))).toEqual([]);
  });

  test('a new page and a removed page change the tree', () => {
    expect(tagsOfChange({ method: 'replacePage', args: [page, null], before: null }).all).toBe(true);
    expect(tagsOfChange({ method: 'removePage', args: ['p'], before: page }).all).toBe(true);
  });

  test('the root page has no parent menu', () => {
    const root = { id: ROOT, isRoot: true, name: 'Home' };
    const result = tagsOfChange({ method: 'replacePage', args: [{ ...root, name: 'Start' }, null], before: root });
    expect(sorted(result)).toEqual({ all: false, tags: ['navpage:r', 'page:r', 'pages:*', 'pages:default'] });
  });

  test('an independent item: the item and the selections of its type, old and new', () => {
    const plan = type => ({ item: { id: 'i', type }, slots: {}, embedded: [] });
    expect(sorted(tagsOfChange({ method: 'replaceIndependentItem', args: [plan('news')], before: null })))
      .toEqual({ all: false, tags: ['item:i', 'items:*', 'items:news'] });
    expect(sorted(tagsOfChange({ method: 'replaceIndependentItem', args: [plan('event')], before: { id: 'i', type: 'news' } })))
      .toEqual({ all: false, tags: ['item:i', 'items:*', 'items:event', 'items:news'] });
    expect(sorted(tagsOfChange({ method: 'removeIndependentItem', args: ['i'], before: { id: 'i', type: 'news' } })))
      .toEqual({ all: false, tags: ['item:i', 'items:*', 'items:news'] });
  });

  test('a shared document: that document in that locale', () => {
    expect(tagsOfChange({ method: 'putShared', args: ['lang', 'en-GB', {}] })).toEqual({ all: false, tags: ['shared:lang:en-GB'] });
    expect(tagsOfChange({ method: 'removeShared', args: ['footer', null] })).toEqual({ all: false, tags: ['shared:footer:'] });
  });

  test('clearing the content, and an unknown write: everything', () => {
    expect(tagsOfChange({ method: 'clear', args: [] }).all).toBe(true);
    expect(tagsOfChange({ method: 'somethingNew', args: [] }).all).toBe(true);
  });
});
