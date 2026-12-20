// What the menus cost per rendered page, for sites of growing size.
//
//   ddev exec -s node node bench/menus.mjs [pages ...]      default: 100 1000 5000 20000
//
// Uses the server's own repository (SQLite file), menu code and Handlebars, with nine menus like
// those of a large real set (a four-level off-canvas tree, topics, breadcrumb, three lists, two
// project trees, footer links) and about 1.5 KB of data per page. Per size it reports, in ms per
// request:
//   read      reading every page from the repository
//   build     building the page tree from them
//   menus     computing the menus of a page deep in the site
//   render    rendering all menu entries with a recursive template
//   uncached  read + build + menus + render: a request without the cache
//   cached    taking the tree from a warm cache + menus + render
//   cold      a request after a page write: the cache rebuilds first
// and the number of menu entries and the heap the cached tree takes.
// The SQLite files are written to data/bench/ and removed afterwards.
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import Handlebars from 'handlebars';
import { SqliteRepository } from '../src/services/storage/sqlite-repository.js';
import { MenuTree, buildMenus } from '../src/services/templates/menus.js';

let cacheModule = null;
try {
  cacheModule = await import('../src/services/templates/page-tree-cache.js');
} catch {
  // Before the cache exists only the uncached figures are measured
}

const MENUS = {
  menuOffCanvas: { kind: 'tree', start: 'section', depth: 4, firstLevel: 0, entries: 'pages', fields: { path: 'link', level: 'lvl' } },
  menuTopics: { kind: 'tree', start: 'section', depth: 2, maxEntries: 5, entries: 'pages', fields: { path: 'link' }, entryData: { subtitle: 'data.pageTitle.subtitle' } },
  menuBreadcrumb: { kind: 'breadcrumb', start: 'section', entries: 'pages', fields: { path: 'link' } },
  menuMeta: { kind: 'list', list: 'meta', entries: 'pages', fields: { path: 'link' } },
  menuFooter: { kind: 'list', list: 'footer', entries: 'pages', fields: { path: 'link' } },
  menuAccessibility: { kind: 'list', list: 'accessibility', entries: 'pages', fields: { path: 'link' } },
  menuProject: { kind: 'tree', start: 'section', depth: 4, maxEntries: 5, firstLevel: 0, entries: 'pages', fields: { path: 'link', level: 'lvl' }, entryData: { subtitle: 'data.pageTitle.subtitle' } },
  menuLandingPage: { kind: 'tree', start: 'section', depth: 4, maxEntries: 5, firstLevel: 0, entries: 'pages', fields: { path: 'link', level: 'lvl' }, entryData: { subtitle: 'data.pageTitle.subtitle' } },
  footerLinks: { kind: 'tree', start: 'section', depth: 1, maxEntries: 5, entries: 'pages', fields: { path: 'link' }, entryData: { subtitle: 'data.pageTitle.subtitle' } }
};
const VALUE_PATHS = ['data.pageTitle.subtitle'];

const hbs = Handlebars.create();
hbs.registerPartial('entries', '<ul>{{#each this}}<li><a href="{{link}}">{{title}}</a>{{#if subtitle}}<span>{{subtitle}}</span>{{/if}}{{#if children}}{{> entries children}}{{/if}}</li>{{/each}}</ul>');
const template = hbs.compile('{{#each this}}{{#if this}}<nav>{{> entries pages}}</nav>{{/if}}{{/each}}');

const filler = 'Lorem ipsum dolor sit amet, consectetur adipiscing elit. '.repeat(20);

/** About `count` pages: 8 top pages (the first two start sections), then 10 children per page, 5 levels deep. */
function site(count) {
  const root = { id: randomUUID(), isRoot: true, slug: '', name: 'Home', navigation: { menus: { meta: [], footer: [] } } };
  const pages = [root];
  const queue = [{ page: root, level: 0 }];
  while (pages.length < count && queue.length) {
    const { page, level } = queue.shift();
    const width = level === 0 ? 8 : 10;
    for (let i = 0; i < width && pages.length < count; i++) {
      const n = pages.length;
      const child = {
        id: randomUUID(), parent: page.id, slug: `p${n}`, name: `Page ${n}`,
        navigation: { title: `Page ${n}`, position: i, hidden: i === 9, section: level === 0 && i < 2 },
        metadata: { title: `Page ${n}`, description: filler.slice(0, 160) },
        data: { pageTitle: { headlineH1: { headline: `Page ${n}` }, subtitle: 'Subtitle' }, teaser: filler }
      };
      pages.push(child);
      if (level < 4) {
        queue.push({ page: child, level: level + 1 });
      }
    }
  }
  root.navigation.menus.meta = pages.slice(1, 4).map(p => ({ page: p.id }));
  root.navigation.menus.footer = pages.slice(4, 9).map(p => ({ page: p.id }));
  return pages;
}

async function measure(runs, work) {
  await work();
  const start = process.hrtime.bigint();
  for (let i = 0; i < runs; i++) {
    await work();
  }
  return Number(process.hrtime.bigint() - start) / 1e6 / runs;
}

const countEntries = list => (Array.isArray(list) ? list.reduce((sum, e) => sum + 1 + countEntries(e.children), 0) : 0);
const ms = value => (value === null ? '-' : value.toFixed(1));

const sizes = process.argv.slice(2).map(Number);
fs.mkdirSync('data/bench', { recursive: true });
console.log('pages    read   build   menus  render   uncached   cached    cold   entries   tree heap');
for (const count of sizes.length ? sizes : [100, 1000, 5000, 20000]) {
  const file = `data/bench/menus-${count}.sqlite`;
  const remove = () => ['', '-wal', '-shm'].forEach(suffix => fs.rmSync(file + suffix, { force: true }));
  remove();
  const repository = new SqliteRepository({ location: file });
  const pages = site(count);
  for (const page of pages) {
    await repository.replacePage(page, null);
  }
  // A page on the fourth level, inside the second section
  const current = pages.find(page => page.slug === `p${Math.min(pages.length - 1, 8 + 8 * 10 + 15)}`) || pages[pages.length - 1];
  const runs = count >= 20000 ? 10 : count >= 5000 ? 30 : 200;

  const stored = await repository.listPages();
  const tree = new MenuTree(stored);
  const menus = buildMenus(MENUS, tree, current.id);
  const read = await measure(runs, () => repository.listPages());
  const build = await measure(runs, () => new MenuTree(stored));
  const compute = await measure(runs, () => buildMenus(MENUS, tree, current.id));
  const render = await measure(runs, () => template(menus));
  const uncached = await measure(runs, async () => template(buildMenus(MENUS, new MenuTree(await repository.listPages()), current.id)));

  let cached = null;
  let cold = null;
  let heap = null;
  if (cacheModule) {
    global.gc && global.gc();
    const before = process.memoryUsage().heapUsed;
    const cache = new cacheModule.MemoryPageTreeCache(repository);
    await cache.tree(VALUE_PATHS);
    global.gc && global.gc();
    heap = (process.memoryUsage().heapUsed - before) / 1024 / 1024;
    cached = await measure(runs, async () => template(buildMenus(MENUS, await cache.tree(VALUE_PATHS), current.id)));
    cold = await measure(runs, async () => {
      cache.invalidate();
      return template(buildMenus(MENUS, await cache.tree(VALUE_PATHS), current.id));
    });
  }
  const entries = Object.values(menus).reduce((sum, menu) => sum + (menu ? countEntries(menu.pages) : 0), 0);
  console.log([
    String(pages.length).padEnd(6), ms(read).padStart(6), ms(build).padStart(7), ms(compute).padStart(7), ms(render).padStart(7),
    ms(uncached).padStart(10), ms(cached).padStart(8), ms(cold).padStart(7), String(entries).padStart(9),
    (heap === null ? '-' : `${heap.toFixed(1)} MB`).padStart(11)
  ].join(' '));
  repository.close();
  remove();
}
