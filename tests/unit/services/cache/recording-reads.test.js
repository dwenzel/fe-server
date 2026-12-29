/**
 * Unit tests for the wrappers that record what rendering reads
 */
import { describe, test, expect, beforeEach, jest } from '@jest/globals';
import { recording } from '../../../../src/services/cache/dependencies.js';
import { recordingReads, recordingTree, recordingPageTreeCache } from '../../../../src/services/cache/recording-reads.js';
import { MemoryRepository } from '../../../../src/services/storage/memory-repository.js';
import { MenuTree, buildMenus } from '../../../../src/services/templates/menus.js';

const ROOT = '00000000-0000-4000-8000-000000000001';
const ABOUT = '00000000-0000-4000-8000-000000000002';
const TEAM = '00000000-0000-4000-8000-000000000003';
const NEWS = '00000000-0000-4000-8000-000000000004';
const ITEM = '00000000-0000-4000-8000-000000000010';

const pages = [
  { id: ROOT, isRoot: true, name: 'Home' },
  { id: ABOUT, parent: ROOT, slug: 'about', name: 'About', navigation: { section: true } },
  { id: TEAM, parent: ABOUT, slug: 'team', name: 'Team' },
  { id: NEWS, parent: ROOT, slug: 'news', name: 'News', type: 'news-list', navigation: { menus: { quick: [{ page: TEAM }] } } }
];

/** The tags a read adds, and its result. */
async function tagsOf(read) {
  const { tags, result } = recording(read);
  const value = await result;
  return { tags: [...tags].sort(), result: value };
}

describe('Recording repository reads', () => {
  let repository;

  beforeEach(async () => {
    const stored = new MemoryRepository();
    for (const page of pages) {
      await stored.replacePage(page, null);
    }
    await stored.replaceIndependentItem({ item: { id: ITEM, type: 'news', data: { title: 'x' } }, slots: {}, embedded: [] });
    await stored.putShared('lang', 'en-GB', { more: 'More' });
    repository = recordingReads(stored);
  });

  test.each([
    ['getPage', r => r.getPage(ABOUT), [`page:${ABOUT}`]],
    ['hasPage', r => r.hasPage(ABOUT), [`page:${ABOUT}`]],
    ['rootPage', r => r.rootPage(), [`page:${ROOT}`, 'tree']],
    ['childrenOf', r => r.childrenOf(ABOUT), [`page:${ABOUT}`, `page:${TEAM}`, 'tree']],
    ['resolvePath', r => r.resolvePath(['about', 'team']), [`page:${TEAM}`, 'tree']],
    ['resolveNearest', r => r.resolveNearest(['about', 'missing']), [`page:${ABOUT}`, 'tree']],
    ['listPages', r => r.listPages(), ['pages:*', 'tree']],
    ['getItem', r => r.getItem(ITEM), [`item:${ITEM}`]],
    ['slotsOf a page', r => r.slotsOf('page', ABOUT), [`page:${ABOUT}`]],
    ['slotsOf an item', r => r.slotsOf('item', ITEM), [`item:${ITEM}`]],
    ['listItems', r => r.listItems(), ['items:*']],
    ['selectItems', r => r.selectItems({ pick: 'items' }, ['news', 'event']), ['items:event', 'items:news']],
    ['selectPages', r => r.selectPages({ pick: 'pages' }, ['news-list']), ['pages:news-list']],
    ['selectItems with ids', r => r.selectItems({ pick: 'items', type: 'news', ids: [ITEM, TEAM] }, ['news']), [`item:${TEAM}`, `item:${ITEM}`]],
    ['selectPages with ids', r => r.selectPages({ pick: 'pages', ids: [TEAM, ABOUT] }, ['default', 'news-list']), [`page:${ABOUT}`, `page:${TEAM}`]],
    ['getShared', r => r.getShared('lang', 'en-GB'), ['shared:lang:en-GB']],
    ['getShared without locale', r => r.getShared('lang', null), ['shared:lang:']]
  ])('%s', async (name, read, expected) => {
    expect((await tagsOf(() => read(repository))).tags).toEqual(expected);
  });

  test('a read returns what the repository returns', async () => {
    expect((await tagsOf(() => repository.getPage(ABOUT))).result).toEqual(expect.objectContaining({ id: ABOUT, slug: 'about' }));
    expect(await repository.resolvePath(['nothing'])).toBeNull();
  });

  test('a missing page found by path adds only the tree', async () => {
    expect((await tagsOf(() => repository.resolvePath(['nothing']))).tags).toEqual(['tree']);
  });

  test('writes and other methods pass through without tags', async () => {
    const { tags } = await tagsOf(async () => {
      await repository.putShared('footer', null, { text: 'y' });
      await repository.listShared();
    });
    expect(tags).toEqual([]);
    expect(await repository.getShared('footer', null)).toEqual({ text: 'y' });
  });
});

describe('Recording menu tree reads', () => {
  const tree = new MenuTree(pages);

  test('a tree menu adds the pages whose children it lists, and the line of the current page', async () => {
    const declarations = { main: { kind: 'tree', start: 'section', depth: 2 } };
    const { tags, result } = await tagsOf(() => buildMenus(declarations, recordingTree(tree), TEAM));
    expect(result.main.map(entry => entry.title)).toEqual(['Team']);
    expect(tags).toEqual([`nav:${ABOUT}`, `nav:${TEAM}`, `navpage:${ABOUT}`, `navpage:${ROOT}`, `navpage:${TEAM}`, 'tree'].sort());
  });

  test('a breadcrumb adds the pages on the line', async () => {
    const declarations = { crumbs: { kind: 'breadcrumb' } };
    const { tags, result } = await tagsOf(() => buildMenus(declarations, recordingTree(tree), TEAM));
    expect(result.crumbs.map(entry => entry.title)).toEqual(['Home', 'About', 'Team']);
    expect(tags).toEqual([`navpage:${ABOUT}`, `navpage:${ROOT}`, `navpage:${TEAM}`, 'tree'].sort());
  });

  test('a list menu adds the pages it names', async () => {
    const declarations = { quick: { kind: 'list' } };
    const { tags, result } = await tagsOf(() => buildMenus(declarations, recordingTree(tree), NEWS));
    expect(result.quick.map(entry => entry.title)).toEqual(['Team']);
    expect(tags).toEqual(expect.arrayContaining([`navpage:${TEAM}`, `navpage:${NEWS}`]));
  });

  test('a languages menu adds the group of the current page and its pages', async () => {
    const translated = new MenuTree([...pages, { id: 'news-en', parent: ROOT, slug: 'news-en', name: 'News', translationOf: NEWS, locale: 'en-US' }]);
    const declarations = { switch: { kind: 'languages' } };
    const fromOriginal = await tagsOf(() => buildMenus(declarations, recordingTree(translated), NEWS));
    const fromTranslation = await tagsOf(() => buildMenus(declarations, recordingTree(translated), 'news-en'));

    expect(fromOriginal.result.switch.map(entry => entry.path)).toEqual(['/news', '/news-en']);
    expect(fromOriginal.tags).toEqual(expect.arrayContaining([`group:${NEWS}`, `navpage:${NEWS}`, 'navpage:news-en', 'tree']));
    expect(fromTranslation.tags).toEqual(expect.arrayContaining([`group:${NEWS}`]));
  });

  test('a menu from a fixed path adds the tree', async () => {
    const declarations = { sub: { kind: 'tree', start: '/about' } };
    const { tags } = await tagsOf(() => buildMenus(declarations, recordingTree(tree), NEWS));
    expect(tags).toEqual(expect.arrayContaining(['tree', `nav:${ABOUT}`]));
  });

  test('menus built from a recording tree equal those of the tree', () => {
    const declarations = { main: { kind: 'tree', depth: 3 }, crumbs: { kind: 'breadcrumb' }, quick: { kind: 'list' } };
    expect(buildMenus(declarations, recordingTree(tree), TEAM)).toEqual(buildMenus(declarations, tree, TEAM));
    expect(buildMenus(declarations, recordingTree(tree), null)).toEqual(buildMenus(declarations, tree, null));
  });

  test('the children of a page, hidden ones included, record the children of that page', async () => {
    const { tags, result } = await tagsOf(async () => recordingTree(tree).childrenOf(ROOT));
    expect(result).toEqual(tree.childrenOf(ROOT));
    expect(tags).toEqual([`nav:${ROOT}`]);
  });

  test('the page tree cache is read outside the recording; invalidate passes through', async () => {
    const reads = recordingReads(new MemoryRepository());
    const cache = { tree: jest.fn(async () => { await reads.listPages(); return tree; }), invalidate: jest.fn() };
    const recorded = recordingPageTreeCache(cache);
    const { tags } = await tagsOf(async () => (await recorded.tree(['data.x'])).visibleChildren(ROOT));
    expect(cache.tree).toHaveBeenCalledWith(['data.x']);
    expect(tags).toEqual([`nav:${ROOT}`]);
    recorded.invalidate();
    expect(cache.invalidate).toHaveBeenCalled();
  });
});
