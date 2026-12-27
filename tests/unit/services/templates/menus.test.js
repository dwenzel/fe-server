/**
 * Tests for the menus a template set declares: their check and how they are derived from the page tree
 */
import { describe, test, expect } from '@jest/globals';
import { checkMenus, buildMenus, MenuTree } from '../../../../src/services/templates/menus.js';
import { checkManifest } from '../../../../src/services/templates/template-set.js';
import { HandlebarsSetRenderer } from '../../../../src/services/templates/handlebars-set-renderer.js';

/*
 * root (/)
 * ├── about (/about), position 2
 * │   ├── team (/about/team)
 * │   │   └── people (/about/team/people)
 * │   └── secret (/about/secret), hidden
 * │       └── below-secret (/about/secret/below)
 * ├── news (/news), position 1, menu title "Latest"
 * ├── project (/project), section, no position
 * │   ├── goals (/project/goals), metadata title, subtitle in data
 * │   │   └── detail (/project/goals/detail)
 * │   └── partners (/project/partners)
 * └── loose (no slug: not reachable)
 */
const page = (id, parent, slug, extra = {}) => ({ id, parent, slug, name: id[0].toUpperCase() + id.slice(1), ...extra });
const pages = [
  { id: 'root', isRoot: true, slug: '', name: 'Home' },
  page('about', 'root', 'about', { navigation: { position: 2 } }),
  page('team', 'about', 'team'),
  page('people', 'team', 'people'),
  page('secret', 'about', 'secret', { navigation: { hidden: true } }),
  page('below-secret', 'secret', 'below'),
  page('news', 'root', 'news', { navigation: { position: 1, title: 'Latest' } }),
  page('project', 'root', 'project', { navigation: { section: true } }),
  page('goals', 'project', 'goals', { metadata: { title: 'Our goals' }, data: { subtitle: 'What we want' } }),
  page('detail', 'goals', 'detail'),
  page('partners', 'project', 'partners'),
  page('loose', 'root', undefined)
];
const tree = new MenuTree(pages);
const menu = (declaration, current) => buildMenus({ m: declaration }, tree, current).m;
const titles = entries => entries.map(entry => entry.title);

describe('Menus', () => {
  describe('declarations', () => {
    test('accepts trees and breadcrumbs with every option', () => {
      expect(checkMenus({
        main: { kind: 'tree', start: 'section', depth: 4, maxEntries: 5, firstLevel: 0, entries: 'pages', fields: { path: 'link', level: 'lvl', subtitle: 'sub' }, entryData: { subtitle: 'data.subtitle', key: 'metadata.title', anchor: 'id' } },
        crumbs: { kind: 'breadcrumb', start: '/about', fromLevel: 1, firstLevel: 1, hidden: 'skip', entries: 'pages', fields: { path: 'link' } },
        plain: { kind: 'tree', start: 'root' },
        footer: { kind: 'list', list: 'footer', maxEntries: 3, entries: 'pages', fields: { path: 'link', external: 'isExternal' }, entryData: { sub: 'data.subtitle' } }
      })).toEqual([]);
    });

    test.each([
      [{ kind: 'menu' }, 'menu "m": kind must be one of: tree, breadcrumb, list, languages'],
      [{}, 'menu "m": kind is missing'],
      [{ kind: 'tree', colour: 'red' }, 'menu "m": unknown option colour'],
      [{ kind: 'breadcrumb', depth: 2 }, 'menu "m": option depth applies only to a tree menu'],
      [{ kind: 'breadcrumb', maxEntries: 2 }, 'menu "m": option maxEntries applies only to a tree or list menu'],
      [{ kind: 'list', start: 'root' }, 'menu "m": option start applies only to a tree or breadcrumb menu'],
      [{ kind: 'list', depth: 2 }, 'menu "m": option depth applies only to a tree menu'],
      [{ kind: 'list', firstLevel: 0 }, 'menu "m": option firstLevel applies only to a tree or breadcrumb menu'],
      [{ kind: 'tree', list: 'footer' }, 'menu "m": option list applies only to a list menu'],
      [{ kind: 'list', list: '' }, 'menu "m": list must be the name of a menu list'],
      [{ kind: 'list', fields: { level: 'lvl' } }, 'menu "m": fields: entries have no field level'],
      [{ kind: 'list', entryData: { external: 'data.x' } }, 'menu "m": entryData key "external" must be non-empty and not one of: title, path, active, current, external'],
      [{ kind: 'tree', fromLevel: 1 }, 'menu "m": option fromLevel applies only to a breadcrumb menu'],
      [{ kind: 'tree', hidden: 'skip' }, 'menu "m": option hidden applies only to a breadcrumb menu'],
      [{ kind: 'breadcrumb', hidden: 'drop' }, 'menu "m": hidden must be show or skip'],
      [{ kind: 'tree', start: 'about' }, 'menu "m": start must be root, section or the path of a page, such as /about'],
      [{ kind: 'tree', depth: 0 }, 'menu "m": depth must be an integer of at least 1'],
      [{ kind: 'tree', maxEntries: 1.5 }, 'menu "m": maxEntries must be an integer of at least 1'],
      [{ kind: 'breadcrumb', fromLevel: -1 }, 'menu "m": fromLevel must be an integer of at least 0'],
      [{ kind: 'tree', firstLevel: '0' }, 'menu "m": firstLevel must be an integer of at least 0'],
      [{ kind: 'tree', entries: '' }, 'menu "m": entries must be a non-empty string'],
      [{ kind: 'tree', fields: ['link'] }, 'menu "m": fields must be an object of field names and new names'],
      [{ kind: 'tree', fields: { url: 'link' } }, 'menu "m": fields: entries have no field url'],
      [{ kind: 'tree', fields: { path: '' } }, 'menu "m": fields: the new name of path must be a non-empty string'],
      [{ kind: 'tree', fields: { path: 'title' } }, 'menu "m": fields: two fields would be named title'],
      [{ kind: 'tree', entryData: 'data.x' }, 'menu "m": entryData must be an object of entry keys and paths'],
      [{ kind: 'tree', entryData: { title: 'data.title' } }, 'menu "m": entryData key "title" must be non-empty and not one of: title, path, level, active, current, children'],
      [{ kind: 'tree', entryData: { label: 'name' } }, 'menu "m": entryData label: path must be id, type, or data or metadata followed by property names'],
      ['tree', 'menu "m": must be an object']
    ])('rejects %j', (declaration, problem) => {
      expect(checkMenus({ m: declaration })).toContain(problem);
    });

    test('menus must be an object, and a menu needs a name', () => {
      expect(checkMenus([])).toEqual(['manifest entry "menus" must be an object of menu names and declarations']);
      expect(checkMenus({ '': { kind: 'tree' } })).toEqual(['a menu name must not be empty']);
    });

    test('a manifest reports the problems of its menus; menus are optional', () => {
      const manifest = { name: 'n', version: '1', language: 'handlebars', publicPath: '/assets', styles: [], scripts: [], shell: '@shell', shared: [] };

      expect(checkManifest(manifest)).toEqual([]);
      expect(checkManifest({ ...manifest, menus: { main: { kind: 'tree', depth: 0 } } })).toEqual(['menu "main": depth must be an integer of at least 1']);
      expect(checkManifest({ ...manifest, shared: ['main', 'labels'], menus: { main: { kind: 'tree' } } })).toEqual(['"main" names both shared data and a menu']);
    });
  });

  describe('trees', () => {
    test('lists the visible children of the root by position, then in storage order, with paths and levels', () => {
      expect(menu({ kind: 'tree' }, 'news')).toEqual([
        { title: 'Latest', path: '/news', level: 1, active: true, current: true, children: [] },
        { title: 'About', path: '/about', level: 1, children: [] },
        { title: 'Project', path: '/project', level: 1, children: [] }
      ]);
    });

    test('a page on the second level marks its parent active and itself active and current', () => {
      const entries = menu({ kind: 'tree', depth: 2 }, 'team');

      expect(titles(entries)).toEqual(['Latest', 'About', 'Project']);
      expect(entries[1]).toEqual({ title: 'About', path: '/about', level: 1, active: true, children: [{ title: 'Team', path: '/about/team', level: 2, active: true, current: true, children: [] }] });
      expect(titles(entries[2].children)).toEqual(['Our goals', 'Partners']);
    });

    test('leaves out a hidden page with the pages below it, and pages that cannot be reached', () => {
      const entries = menu({ kind: 'tree', depth: 3 }, 'below-secret');

      expect(titles(entries[1].children)).toEqual(['Team']);
      expect(titles(entries)).not.toContain('Loose');
      expect(JSON.stringify(entries)).not.toContain('current');
    });

    test('stops at the depth', () => {
      expect(menu({ kind: 'tree', depth: 2 }, 'people')[1].children[0].children).toEqual([]);
      expect(titles(menu({ kind: 'tree', depth: 3 }, 'people')[1].children[0].children)).toEqual(['People']);
    });

    test('limits the first level', () => {
      expect(titles(menu({ kind: 'tree', maxEntries: 2 }, 'news'))).toEqual(['Latest', 'About']);
    });

    test('starts at a path; an unknown path gives an empty menu', () => {
      expect(titles(menu({ kind: 'tree', start: '/about' }, 'news'))).toEqual(['Team']);
      expect(titles(menu({ kind: 'tree', start: '/about/' }, 'news'))).toEqual(['Team']);
      expect(menu({ kind: 'tree', start: '/missing' }, 'news')).toEqual([]);
    });

    test('starts at the section of the current page, else at the root', () => {
      expect(titles(menu({ kind: 'tree', start: 'section' }, 'detail'))).toEqual(['Our goals', 'Partners']);
      expect(titles(menu({ kind: 'tree', start: 'section' }, 'project'))).toEqual(['Our goals', 'Partners']);
      expect(titles(menu({ kind: 'tree', start: 'section' }, 'team'))).toEqual(['Latest', 'About', 'Project']);
    });

    test('numbers levels from firstLevel', () => {
      const entries = menu({ kind: 'tree', depth: 2, firstLevel: 0 }, 'team');

      expect(entries[1].level).toBe(0);
      expect(entries[1].children[0].level).toBe(1);
    });

    test('without a current page: no marks', () => {
      expect(JSON.stringify(menu({ kind: 'tree', depth: 3 }, null))).not.toMatch(/active|current/);
      expect(titles(menu({ kind: 'tree', start: 'section' }, null))).toEqual(['Latest', 'About', 'Project']);
    });
  });

  describe('breadcrumbs', () => {
    test('lists the pages from the root to the current page, the last current', () => {
      expect(menu({ kind: 'breadcrumb' }, 'people')).toEqual([
        { title: 'Home', path: '/', level: 1, active: true },
        { title: 'About', path: '/about', level: 2, active: true },
        { title: 'Team', path: '/about/team', level: 3, active: true },
        { title: 'People', path: '/about/team/people', level: 4, active: true, current: true }
      ]);
    });

    test('lists hidden pages, also with hidden: show', () => {
      expect(titles(menu({ kind: 'breadcrumb' }, 'below-secret'))).toEqual(['Home', 'About', 'Secret', 'Below-secret']);
      expect(titles(menu({ kind: 'breadcrumb', hidden: 'show' }, 'below-secret'))).toEqual(['Home', 'About', 'Secret', 'Below-secret']);
    });

    test('hidden: skip leaves out a hidden page above and keeps the pages below it, with consecutive levels', () => {
      expect(menu({ kind: 'breadcrumb', hidden: 'skip' }, 'below-secret')).toEqual([
        { title: 'Home', path: '/', level: 1, active: true },
        { title: 'About', path: '/about', level: 2, active: true },
        { title: 'Below-secret', path: '/about/secret/below', level: 3, active: true, current: true }
      ]);
    });

    test('hidden: skip leaves out a hidden current page and marks no entry current', () => {
      const entries = menu({ kind: 'breadcrumb', hidden: 'skip' }, 'secret');
      expect(titles(entries)).toEqual(['Home', 'About']);
      expect(entries.some(entry => entry.current)).toBe(false);
    });

    test('hidden: skip applies after the level the breadcrumb begins at', () => {
      expect(titles(menu({ kind: 'breadcrumb', fromLevel: 2, hidden: 'skip' }, 'below-secret'))).toEqual(['Below-secret']);
    });

    test('begins at a level, counting the start page as level 0', () => {
      expect(titles(menu({ kind: 'breadcrumb', fromLevel: 1 }, 'team'))).toEqual(['About', 'Team']);
    });

    test('begins at the section; a page outside the start gives an empty breadcrumb', () => {
      expect(titles(menu({ kind: 'breadcrumb', start: 'section' }, 'detail'))).toEqual(['Project', 'Our goals', 'Detail']);
      expect(menu({ kind: 'breadcrumb', start: '/project' }, 'team')).toEqual([]);
      expect(menu({ kind: 'breadcrumb' }, null)).toEqual([]);
    });
  });

  describe('entries', () => {
    test('title: menu title, else metadata title, else name', () => {
      expect(titles(menu({ kind: 'tree', start: '/project' }, null))).toEqual(['Our goals', 'Partners']);
      expect(menu({ kind: 'tree' }, null)[0].title).toBe('Latest');
    });

    test('further values of a page, left out where the page lacks them', () => {
      const entries = menu({ kind: 'tree', start: '/project', entryData: { subtitle: 'data.subtitle', anchor: 'id' } }, null);

      expect(entries[0]).toMatchObject({ subtitle: 'What we want', anchor: 'goals' });
      expect(entries[1]).not.toHaveProperty('subtitle');
    });

    test('fields are renamed on every level; entries wrap the first level only', () => {
      const result = menu({ kind: 'tree', depth: 2, firstLevel: 0, entries: 'pages', fields: { path: 'link', level: 'lvl' } }, 'team');

      expect(Object.keys(result)).toEqual(['pages']);
      expect(result.pages[1]).toMatchObject({ link: '/about', lvl: 0 });
      expect(Array.isArray(result.pages[1].children)).toBe(true);
      expect(result.pages[1].children[0]).toEqual({ title: 'Team', link: '/about/team', lvl: 1, active: true, current: true, children: [] });
    });
  });

  describe('lists', () => {
    // The root carries the default footer, the section page "project" its own; "about" an empty meta list
    const listPages = pages.map(page => {
      if (page.id === 'root') {
        return { ...page, navigation: { menus: {
          footer: [{ page: 'secret' }, { page: 'news', title: 'Press' }, { page: 'missing' }, { page: 'loose' }, { url: 'https://example.org/', title: 'Elsewhere', values: { icon: 'out' } }],
          meta: [{ page: 'about' }]
        } } };
      }
      if (page.id === 'project') {
        return { ...page, navigation: { ...page.navigation, menus: { footer: [{ page: 'partners', values: { isPlain: true, title: 'ignored' } }] } } };
      }
      if (page.id === 'about') {
        return { ...page, navigation: { ...page.navigation, menus: { meta: [] } } };
      }
      return page;
    });
    const listTree = new MenuTree(listPages);
    const footer = (current, declaration = {}) => buildMenus({ footer: { kind: 'list', ...declaration } }, listTree, current).footer;

    test('the root\'s list: hidden pages listed, missing and unreachable ones left out, own titles and links', () => {
      expect(footer('news')).toEqual([
        { title: 'Secret', path: '/about/secret' },
        { title: 'Press', path: '/news', active: true, current: true },
        { title: 'Elsewhere', path: 'https://example.org/', external: true, icon: 'out' }
      ]);
    });

    test('the current hidden page is marked current, its ancestors active', () => {
      expect(footer('below-secret')[0]).toEqual({ title: 'Secret', path: '/about/secret', active: true });
      expect(footer('secret')[0]).toEqual({ title: 'Secret', path: '/about/secret', active: true, current: true });
    });

    test('the nearest list at or above the current page applies; values do not replace server fields', () => {
      expect(footer('detail')).toEqual([{ title: 'Partners', path: '/project/partners', isPlain: true }]);
      expect(footer('project')).toEqual([{ title: 'Partners', path: '/project/partners', isPlain: true }]);
      expect(footer('team').map(entry => entry.title)).toEqual(['Secret', 'Press', 'Elsewhere']);
    });

    test('an item rendered by id gets the root\'s list without marks', () => {
      expect(footer(null).map(entry => Object.keys(entry))).toEqual([['title', 'path'], ['title', 'path'], ['title', 'path', 'external', 'icon']]);
    });

    test('the list is named by the declaration, else by the menu; limited, renamed and with values of the page', () => {
      const result = buildMenus({
        menuMeta: { kind: 'list', list: 'meta', entries: 'pages', fields: { path: 'link' }, entryData: { anchor: 'id' } },
        meta: { kind: 'list' }
      }, listTree, 'news');

      expect(result.menuMeta).toEqual({ pages: [{ title: 'About', link: '/about', anchor: 'about' }] });
      expect(result.meta).toEqual([{ title: 'About', path: '/about' }]);
      expect(footer('news', { maxEntries: 1 }).map(entry => entry.title)).toEqual(['Secret']);
    });

    test('an empty list is an empty menu, not the list above; a wrapped empty menu is null', () => {
      expect(buildMenus({ meta: { kind: 'list' } }, listTree, 'team').meta).toEqual([]);
      expect(buildMenus({ meta: { kind: 'list', entries: 'pages' } }, listTree, 'team').meta).toBeNull();
      expect(buildMenus({ none: { kind: 'list', entries: 'pages' } }, listTree, 'team').none).toBeNull();
    });
  });

  test('a wrapped tree or breadcrumb without entries is null', () => {
    expect(buildMenus({ crumbs: { kind: 'breadcrumb', entries: 'pages' } }, tree, null).crumbs).toBeNull();
    expect(buildMenus({ sub: { kind: 'tree', start: '/news', entries: 'pages' } }, tree, 'news').sub).toBeNull();
  });

  test('a template three levels deep finds the menus as shared data', () => {
    const templates = new HandlebarsSetRenderer(new Map(Object.entries({
      '@page': '<div>{{> @header}}</div>',
      '@header': '<header>{{> @nav}}</header>',
      '@nav': '<nav>{{#each main.pages}}<a href="{{link}}"{{#if current}} aria-current="page"{{/if}}>{{title}}</a>{{/each}}</nav>'
    })));
    const menus = buildMenus({ main: { kind: 'tree', entries: 'pages', fields: { path: 'link' } } }, tree, 'news');

    expect(templates.render('@page', {}, { shared: menus }))
      .toBe('<div><header><nav><a href="/news" aria-current="page">Latest</a><a href="/about">About</a><a href="/project">Project</a></nav></header></div>');
  });
});

/*
 * root (/), de-DE
 * ├── about (/about), German original
 * ├── en (/en), en-US
 * │   └── about-en (/en/about), translation of about
 * ├── fr (/fr), fr-FR
 * │   └── about-fr (/fr/a-propos), translation of about, menu title "À propos"
 * ├── contact (/contact), no translation
 * └── orphan-en (/orphan), en-US, translation of a page not stored
 */
describe('Languages menus', () => {
  const languagePages = [
    { id: 'root', isRoot: true, slug: '', name: 'Start', locale: 'de-DE' },
    page('about', 'root', 'about', { name: 'Über uns' }),
    page('en', 'root', 'en', { locale: 'en-US' }),
    page('fr', 'root', 'fr', { locale: 'fr-FR' }),
    page('about-fr', 'fr', 'a-propos', { translationOf: 'about', navigation: { title: 'À propos' } }),
    page('about-en', 'en', 'about', { translationOf: 'about', name: 'About us', data: { flag: 'gb' } }),
    page('contact', 'root', 'contact'),
    page('orphan-en', 'root', 'orphan', { locale: 'en-US', translationOf: 'missing' })
  ];
  const languageTree = new MenuTree(languagePages);
  const locales = ['de-DE', 'en-US', 'fr-FR'];
  const languages = (current, declaration = { kind: 'languages' }, options = { locales }) => buildMenus({ m: declaration }, languageTree, current, options).m;

  test('the declaration takes only options for the shape of its entries', () => {
    expect(checkMenus({ switch: { kind: 'languages', entries: 'languages', fields: { path: 'link', locale: 'hreflang' }, entryData: { flag: 'data.flag' } } })).toEqual([]);
    expect(checkMenus({ m: { kind: 'languages', start: 'root' } })).toEqual(['menu "m": option start applies only to a tree or breadcrumb menu']);
    expect(checkMenus({ m: { kind: 'languages', depth: 1 } })).toEqual(['menu "m": option depth applies only to a tree menu']);
    expect(checkMenus({ m: { kind: 'languages', maxEntries: 2 } })).toEqual(['menu "m": option maxEntries applies only to a tree or list menu']);
    expect(checkMenus({ m: { kind: 'languages', list: 'x' } })).toEqual(['menu "m": option list applies only to a list menu']);
    expect(checkMenus({ m: { kind: 'languages', fields: { level: 'lvl' } } })).toEqual(['menu "m": fields: entries have no field level']);
    expect(checkMenus({ m: { kind: 'languages', entryData: { locale: 'data.x' } } })).toEqual(['menu "m": entryData key "locale" must be non-empty and not one of: title, path, locale, language, current']);
    expect(checkMenus({ m: { kind: 'languages', entryData: { language: 'data.x' } } })).toEqual(['menu "m": entryData key "language" must be non-empty and not one of: title, path, locale, language, current']);
    expect(checkMenus({ m: { kind: 'languages', fields: { title: 'language' } } })).toEqual(['menu "m": fields: two fields would be named language']);
    expect(checkMenus({ m: { kind: 'languages', fields: { language: 'twoLetterIsoCode' } } })).toEqual([]);
  });

  test('the original lists itself as current and its translations, in the order of the locales', () => {
    expect(languages('about')).toEqual([
      { title: 'Über uns', path: '/about', locale: 'de-DE', language: 'de', current: true },
      { title: 'About us', path: '/en/about', locale: 'en-US', language: 'en' },
      { title: 'À propos', path: '/fr/a-propos', locale: 'fr-FR', language: 'fr' }
    ]);
  });

  test('a translation lists the same group, itself marked current', () => {
    expect(languages('about-fr').map(entry => [entry.locale, entry.current === true])).toEqual([['de-DE', false], ['en-US', false], ['fr-FR', true]]);
  });

  test('without configured locales the entries are ordered by locale name', () => {
    expect(languages('about-en', { kind: 'languages' }, {}).map(entry => entry.locale)).toEqual(['de-DE', 'en-US', 'fr-FR']);
    expect(buildMenus({ m: { kind: 'languages' } }, languageTree, 'about').m.map(entry => entry.locale)).toEqual(['de-DE', 'en-US', 'fr-FR']);
  });

  test('a locale not configured comes after the configured ones', () => {
    expect(languages('about', { kind: 'languages' }, { locales: ['fr-FR', 'de-DE'] }).map(entry => entry.locale)).toEqual(['fr-FR', 'de-DE', 'en-US']);
  });

  test('a page without translations lists only itself; a translation whose original is not stored lists only itself', () => {
    expect(languages('contact')).toEqual([{ title: 'Contact', path: '/contact', locale: 'de-DE', language: 'de', current: true }]);
    expect(languages('orphan-en')).toEqual([{ title: 'Orphan-en', path: '/orphan', locale: 'en-US', language: 'en', current: true }]);
  });

  test('fields are renamed, further values added, and the entries can be wrapped', () => {
    const menu = languages('about', { kind: 'languages', entries: 'languages', fields: { path: 'link', locale: 'hreflang' }, entryData: { flag: 'data.flag' } });

    expect(menu.languages[1]).toEqual({ title: 'About us', link: '/en/about', hreflang: 'en-US', language: 'en', flag: 'gb' });
  });

  test('the language is the primary subtag of the locale, in lower case', () => {
    const tree = new MenuTree([
      { id: 'root', isRoot: true, slug: '', name: 'Start', locale: 'DE' },
      page('pt', 'root', 'pt', { locale: 'pt_BR', translationOf: 'root' }),
      page('zh', 'root', 'zh', { locale: 'zh-Hant-TW', translationOf: 'root' })
    ]);

    expect(buildMenus({ m: { kind: 'languages' } }, tree, 'root').m.map(entry => [entry.locale, entry.language]))
      .toEqual([['DE', 'de'], ['pt_BR', 'pt'], ['zh-Hant-TW', 'zh']]);
  });

  test('an entry without a locale has no language', () => {
    const tree = new MenuTree([{ id: 'root', isRoot: true, slug: '', name: 'Start' }]);

    expect(buildMenus({ m: { kind: 'languages' } }, tree, 'root').m).toEqual([{ title: 'Start', path: '/', current: true }]);
  });

  test('a switch in another shape: renamed fields, at least two entries and a fixed flag', () => {
    const declaration = {
      kind: 'languages', entries: 'languages', minEntries: 2, values: { available: true },
      fields: { path: 'link', locale: 'hreflang', current: 'active', language: 'twoLetterIsoCode' }
    };

    expect(checkMenus({ languageSwitch: declaration })).toEqual([]);
    expect(languages('about', declaration)).toEqual({
      available: true,
      languages: [
        { title: 'Über uns', link: '/about', hreflang: 'de-DE', twoLetterIsoCode: 'de', active: true },
        { title: 'About us', link: '/en/about', hreflang: 'en-US', twoLetterIsoCode: 'en' },
        { title: 'À propos', link: '/fr/a-propos', hreflang: 'fr-FR', twoLetterIsoCode: 'fr' }
      ]
    });
    expect(languages('contact', declaration)).toBeNull();
  });

  test('a header pattern rendered with render finds a switch in its own shape', () => {
    const templates = new HandlebarsSetRenderer(new Map(Object.entries({
      '@page': '<div>{{render \'@header\' header merge=true}}</div>',
      '@header': '<header>{{#if languageSwitch.available}}<ul>{{#each languageSwitch.languages}}<li><a href="{{link}}" hreflang="{{hreflang}}"{{#if active}} aria-current="true"{{/if}}>{{twoLetterIsoCode}}</a></li>{{/each}}</ul>{{/if}}<p>{{label}}</p></header>'
    })));
    const declarations = {
      languageSwitch: {
        kind: 'languages', entries: 'languages', minEntries: 2, values: { available: true },
        fields: { path: 'link', locale: 'hreflang', current: 'active', language: 'twoLetterIsoCode' }
      }
    };
    const render = current => templates.render('@page', {}, { shared: { header: { label: 'Site' }, ...buildMenus(declarations, languageTree, current, { locales }) } });

    expect(render('about-en')).toBe('<div><header><ul>'
      + '<li><a href="/about" hreflang="de-DE">de</a></li>'
      + '<li><a href="/en/about" hreflang="en-US" aria-current="true">en</a></li>'
      + '<li><a href="/fr/a-propos" hreflang="fr-FR">fr</a></li>'
      + '</ul><p>Site</p></header></div>');
    expect(render('contact')).toBe('<div><header><p>Site</p></header></div>');
  });

  test('an item rendered by id has no languages menu entries', () => {
    expect(languages(null)).toEqual([]);
    expect(languages(null, { kind: 'languages', entries: 'languages' })).toBeNull();
  });

  test('a translation that is not reachable is left out', () => {
    const tree = new MenuTree([...languagePages, { id: 'loose-en', parent: 'en', name: 'Loose', translationOf: 'about' }]);

    expect(buildMenus({ m: { kind: 'languages' } }, tree, 'about', { locales }).m.map(entry => entry.path)).toEqual(['/about', '/en/about', '/fr/a-propos']);
  });

  test('a translation of a translation is not followed', () => {
    const tree = new MenuTree([...languagePages, page('about-at', 'root', 'about-at', { locale: 'de-AT', translationOf: 'about-en' })]);

    expect(buildMenus({ m: { kind: 'languages' } }, tree, 'about', { locales }).m.map(entry => entry.path)).toEqual(['/about', '/en/about', '/fr/a-propos']);
    expect(buildMenus({ m: { kind: 'languages' } }, tree, 'about-at', { locales }).m.map(entry => entry.path)).toEqual(['/en/about', '/about-at']);
  });
});

describe('Least number of entries and fixed values', () => {
  test('a breadcrumb with fewer entries than it needs counts as a menu without entries', () => {
    expect(menu({ kind: 'breadcrumb', minEntries: 2 }, 'root')).toEqual([]);
    expect(menu({ kind: 'breadcrumb', entries: 'pages', minEntries: 2 }, 'root')).toBeNull();
    expect(titles(menu({ kind: 'breadcrumb', minEntries: 2 }, 'team'))).toEqual(['Home', 'About', 'Team']);
  });

  test('an unwrapped tree with too few entries is an empty list; entries are counted after maxEntries', () => {
    expect(menu({ kind: 'tree', minEntries: 3 }, 'news').length).toBeGreaterThanOrEqual(3);
    expect(menu({ kind: 'tree', maxEntries: 2, minEntries: 3 }, 'news')).toEqual([]);
  });

  test('a wrapped menu carries its fixed values next to the entries', () => {
    const wrapped = menu({ kind: 'breadcrumb', entries: 'pages', values: { variant: 'compact', count: 3, shown: true } }, 'team');

    expect(Object.keys(wrapped)).toEqual(['variant', 'count', 'shown', 'pages']);
    expect(wrapped).toMatchObject({ variant: 'compact', count: 3, shown: true });
    expect(titles(wrapped.pages)).toEqual(['Home', 'About', 'Team']);
    expect(menu({ kind: 'breadcrumb', entries: 'pages', minEntries: 2, values: { shown: true } }, 'root')).toBeNull();
  });

  test('the least number of entries must be an integer of at least 1', () => {
    expect(checkMenus({ m: { kind: 'tree', minEntries: 1 } })).toEqual([]);
    for (const value of [0, -1, 1.5, '2']) {
      expect(checkMenus({ m: { kind: 'list', minEntries: value } })).toEqual(['menu "m": minEntries must be an integer of at least 1']);
    }
  });

  test('fixed values need wrapped entries, plain values and a name other than the entries', () => {
    expect(checkMenus({ m: { kind: 'list', entries: 'pages', values: { variant: 'compact', count: 0, shown: false } } })).toEqual([]);
    expect(checkMenus({ m: { kind: 'tree', values: { shown: true } } }))
      .toEqual(['menu "m": option values applies only to a menu that wraps its entries (entries)']);
    expect(checkMenus({ m: { kind: 'languages', entries: 'languages', values: { languages: true } } }))
      .toEqual(['menu "m": values: the value languages would replace the entries']);
    expect(checkMenus({ m: { kind: 'tree', entries: 'pages', values: ['shown'] } }))
      .toEqual(['menu "m": values must be an object of names and values']);
    expect(checkMenus({ m: { kind: 'tree', entries: 'pages', values: { a: { b: 1 }, c: [1], d: null, e: true } } }))
      .toEqual(['menu "m": values a, c, d: a value must be a text, a number or a boolean']);
  });
});
