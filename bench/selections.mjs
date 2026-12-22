// What one page selection costs per request, for sites of growing size.
//
//   ddev exec -s node node bench/selections.mjs [pages ...]      default: 1000 5000 20000
//
// A site with two language branches (de-DE and en-US, half the pages each), pages of the types
// article, event and default with a sort date and categories, and about 1.5 KB of data per page.
// The selection is a typical teaser list: articles and events of two categories, newest first, six
// entries. Per size it reports, in ms per selection, on the server's SQLite repository:
//   plain     no holding page: neither exclusion nor locale (an item delivered by id)
//   holder    delivered in a page: the page left out and the locale kept
//   branch    holder, limited to a section below the language branch
//   language  holder, limited to the pages below the language branch
// the total the holder selection counts, and the time in ms to write the site, one page at a time. The SQLite files are written to data/bench/ and
// removed afterwards.
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { SqliteRepository } from '../src/services/storage/sqlite-repository.js';

const TYPES = ['article', 'event'];
const CATEGORIES = Array.from({ length: 20 }, () => randomUUID());
const filler = 'Lorem ipsum dolor sit amet, consectetur adipiscing elit. '.repeat(20);

/** A root without locale, two language branches, then 10 children per page, 5 levels deep. */
function site(count) {
  const root = { id: randomUUID(), isRoot: true, slug: '', name: 'Home' };
  const branches = [
    { id: randomUUID(), parent: root.id, slug: 'de', name: 'Deutsch', locale: 'de-DE' },
    { id: randomUUID(), parent: root.id, slug: 'en', name: 'English', locale: 'en-US' }
  ];
  const pages = [root, ...branches];
  const queue = branches.map(page => ({ page, level: 1 }));
  while (pages.length < count && queue.length) {
    const { page, level } = queue.shift();
    for (let i = 0; i < 10 && pages.length < count; i++) {
      const n = pages.length;
      const type = n % 3 === 0 ? 'article' : (n % 3 === 1 ? 'event' : 'default');
      const day = String(1 + (n % 28)).padStart(2, '0');
      const month = String(1 + (n % 12)).padStart(2, '0');
      const child = {
        id: randomUUID(), parent: page.id, slug: `p${n}`, name: `Page ${n}`, type,
        metadata: { title: `Page ${n}`, description: filler.slice(0, 160) },
        data: {
          sortDate: `${2020 + (n % 7)}-${month}-${day}`,
          categories: [CATEGORIES[n % CATEGORIES.length], CATEGORIES[(n * 7) % CATEGORIES.length]],
          teaser: { headline: `Page ${n}`, text: filler }
        }
      };
      pages.push(child);
      if (level < 5) {
        queue.push({ page: child, level: level + 1 });
      }
    }
  }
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

const ms = value => value.toFixed(2);
const sizes = process.argv.slice(2).map(Number);
fs.mkdirSync('data/bench', { recursive: true });
console.log('pages     plain   holder   branch language   total    write');
for (const count of sizes.length ? sizes : [1000, 5000, 20000]) {
  const file = `data/bench/selections-${count}.sqlite`;
  const remove = () => ['', '-wal', '-shm'].forEach(suffix => fs.rmSync(file + suffix, { force: true }));
  remove();
  const repository = new SqliteRepository({ location: file });
  const pages = site(count);
  const writeStart = process.hrtime.bigint();
  for (const page of pages) {
    await repository.replacePage(page, null);
  }
  const write = Number(process.hrtime.bigint() - writeStart) / 1e6;
  // The holding page: an article deep in the German branch; the section: a page on its first level
  const holder = pages.find(page => page.type === 'article' && page.slug === `p${Math.floor(count / 2) - (Math.floor(count / 2) % 3)}`)
    || pages.find(page => page.type === 'article');
  const section = pages.find(page => page.parent === pages[1].id);
  const selection = {
    pick: 'pages',
    type: TYPES,
    filter: [{ property: 'categories', in: CATEGORIES.slice(0, 2) }],
    order: [{ property: 'sortDate', direction: 'desc' }],
    limit: 6
  };
  const kinds = { sortDate: 'string' };
  const options = { exclude: holder.id, locale: 'de-DE' };
  const runs = count >= 20000 ? 50 : 200;

  const plain = await measure(runs, () => repository.selectPages(selection, TYPES, kinds));
  const held = await measure(runs, () => repository.selectPages(selection, TYPES, kinds, options));
  const branch = await measure(runs, () => repository.selectPages({ ...selection, below: section.id }, TYPES, kinds, options));
  const language = await measure(Math.ceil(runs / 5), () => repository.selectPages({ ...selection, below: pages[1].id }, TYPES, kinds, options));
  const { total } = await repository.selectPages(selection, TYPES, kinds, options);
  console.log([String(pages.length).padEnd(6), ms(plain).padStart(8), ms(held).padStart(8), ms(branch).padStart(8), ms(language).padStart(8), String(total).padStart(7), write.toFixed(0).padStart(8)].join(' '));
  repository.close();
  remove();
}
