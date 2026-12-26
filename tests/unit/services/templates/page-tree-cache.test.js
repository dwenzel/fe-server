/**
 * Unit tests for the page tree cache: lean pages, warm hits, invalidation, value paths, shared
 * rebuilds and writes during a rebuild
 */
import { describe, test, expect, beforeEach, jest } from '@jest/globals';
import { MemoryPageTreeCache, leanPage, menuValuePaths } from '../../../../src/services/templates/page-tree-cache.js';
import { buildMenus, MenuTree } from '../../../../src/services/templates/menus.js';

const root = { id: 'r', isRoot: true, slug: '', name: 'Home', data: { big: 'x'.repeat(1000) } };
const child = {
  id: 'c', parent: 'r', slug: 'about', name: 'About', type: 'default',
  navigation: { title: 'About us', position: 1, menus: { footer: [{ page: 'r' }] } },
  metadata: { title: 'About', description: 'long' },
  data: { pageTitle: { subtitle: 'Who we are', headline: 'H' }, teaser: 'text' }
};

/** A repository whose reads can be held back, to put writes in between. */
function repositoryOf(pages) {
  const repository = {
    pages,
    reads: 0,
    gate: null,
    listPages: jest.fn(async () => {
      repository.reads += 1;
      const snapshot = repository.pages.map(page => ({ ...page }));
      if (repository.gate) {
        await repository.gate;
      }
      return snapshot;
    })
  };
  return repository;
}

describe('Lean pages', () => {
  test('keep what menus read and the given value paths, nothing else', () => {
    expect(leanPage(child, ['data.pageTitle.subtitle'])).toEqual({
      id: 'c', parent: 'r', slug: 'about', name: 'About', type: 'default',
      navigation: child.navigation,
      metadata: { title: 'About' },
      data: { pageTitle: { subtitle: 'Who we are' } }
    });
    expect(leanPage(root, [])).toEqual({ id: 'r', isRoot: true, slug: '', name: 'Home' });
  });

  test('a value the page lacks is left out', () => {
    expect(leanPage(root, ['data.pageTitle.subtitle', 'metadata.keywords'])).not.toHaveProperty('metadata');
  });

  test('menus computed from lean pages equal those from full pages', () => {
    const declarations = {
      main: { kind: 'tree', depth: 2, entries: 'pages', fields: { path: 'link' }, entryData: { subtitle: 'data.pageTitle.subtitle', short: 'metadata.title' } },
      footer: { kind: 'list', list: 'footer' },
      crumbs: { kind: 'breadcrumb' }
    };
    const paths = menuValuePaths(declarations);
    const full = buildMenus(declarations, new MenuTree([root, child]), 'c');
    const lean = buildMenus(declarations, new MenuTree([root, child].map(page => leanPage(page, paths))), 'c');

    expect(paths).toEqual(['data.pageTitle.subtitle', 'metadata.title']);
    expect(lean).toEqual(full);
  });
});

describe('MemoryPageTreeCache', () => {
  let repository;
  let cache;

  beforeEach(() => {
    repository = repositoryOf([root, child]);
    cache = new MemoryPageTreeCache(repository);
  });

  test('a warm cache answers without reading the pages', async () => {
    const first = await cache.tree([]);
    const second = await cache.tree([]);

    expect(second).toBe(first);
    expect(repository.reads).toBe(1);
    expect(first.byPath.get('/about').id).toBe('c');
  });

  test('after invalidation the next request reads the pages again and sees the change', async () => {
    await cache.tree([]);
    repository.pages = [root, { ...child, navigation: { title: 'Renamed' } }];

    cache.invalidate();
    const tree = await cache.tree([]);

    expect(repository.reads).toBe(2);
    expect(tree.byId.get('c').navigation.title).toBe('Renamed');
  });

  test('translation groups follow publication, a move to another group, and removal', async () => {
    const german = { ...root, locale: 'de-DE' };
    const english = { id: 'e', parent: 'r', slug: 'en', name: 'About us', locale: 'en-US', translationOf: 'c', data: { big: 'x' } };
    const groupPaths = tree => tree.groupOf('c').map(page => tree.paths.get(page.id));
    repository.pages = [german, child];
    expect(groupPaths(await cache.tree([]))).toEqual(['/about']);

    repository.pages = [german, child, english];
    cache.invalidate();
    const published = await cache.tree([]);
    expect(groupPaths(published)).toEqual(['/about', '/en']);
    expect(published.byId.get('e')).toEqual({ id: 'e', parent: 'r', slug: 'en', name: 'About us', locale: 'en-US', translationOf: 'c' });
    expect(published.localeOf('c')).toBe('de-DE');

    repository.pages = [german, child, { ...english, translationOf: 'r' }];
    cache.invalidate();
    const moved = await cache.tree([]);
    expect(groupPaths(moved)).toEqual(['/about']);
    expect(moved.groupOf('r').map(page => page.id)).toEqual(['r', 'e']);

    repository.pages = [german, child];
    cache.invalidate();
    expect((await cache.tree([])).groupOf('r').map(page => page.id)).toEqual(['r']);
  });

  test('other value paths rebuild the tree with their values', async () => {
    await cache.tree([]);
    const tree = await cache.tree(['data.pageTitle.subtitle']);

    expect(repository.reads).toBe(2);
    expect(tree.byId.get('c').data.pageTitle.subtitle).toBe('Who we are');
  });

  test('concurrent requests on a cold cache share one rebuild', async () => {
    const trees = await Promise.all([cache.tree([]), cache.tree([]), cache.tree([])]);

    expect(repository.reads).toBe(1);
    expect(trees[1]).toBe(trees[0]);
    expect(trees[2]).toBe(trees[0]);
  });

  test('a rebuild overtaken by a write is not kept, and later requests do not share it', async () => {
    let release;
    repository.gate = new Promise(resolve => { release = resolve; });
    const early = cache.tree([]);
    await Promise.resolve();

    // A page is written while the rebuild reads
    repository.pages = [root, child, { id: 'n', parent: 'r', slug: 'new', name: 'New' }];
    cache.invalidate();
    repository.gate = null;
    const late = cache.tree([]);
    release();

    expect((await early).byId.has('n')).toBe(false);
    expect((await late).byId.has('n')).toBe(true);
    expect((await cache.tree([])).byId.has('n')).toBe(true);
    expect(repository.reads).toBe(2);
  });

  test('a failed rebuild is not kept; the next request tries again', async () => {
    repository.listPages.mockRejectedValueOnce(new Error('disk'));

    await expect(cache.tree([])).rejects.toThrow('disk');
    expect((await cache.tree([])).byId.has('c')).toBe(true);
  });
});
