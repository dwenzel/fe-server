/**
 * Unit tests for building search index documents
 */
import { describe, test, expect } from '@jest/globals';
import { DocumentBuilder, valuesAt } from '../../../../src/services/search/document-builder.js';

/** A repository and page source over plain maps: pages and items by id, slots by "kind:id". */
function contentOf({ pages = [], items = [], slots = {} }) {
  const pageMap = new Map(pages.map(page => [page.id, page]));
  const itemMap = new Map(items.map(item => [item.id, item]));
  const holders = new Map();
  for (const [holder, slotMap] of Object.entries(slots)) {
    const [kind, id] = holder.split(':');
    Object.values(slotMap).flat().filter(entry => entry.item).forEach(entry => holders.set(entry.item, { kind, id }));
  }
  const repository = {
    getPage: async id => pageMap.get(id) || null,
    getItem: async id => itemMap.get(id) || null,
    slotsOf: async (kind, id) => slots[`${kind}:${id}`] || {},
    holderOf: async id => holders.get(id) || null
  };
  const ancestorsOf = async id => {
    const line = [];
    let page = pageMap.get(id);
    while (page && page.parent && pageMap.has(page.parent)) {
      page = pageMap.get(page.parent);
      line.push(page);
    }
    return line;
  };
  const pathOf = async id => {
    const page = pageMap.get(id);
    if (!page) {
      return null;
    }
    const segments = [];
    for (const current of [page, ...await ancestorsOf(id)]) {
      if (current.isRoot) {
        break;
      }
      if (!current.slug) {
        return null;
      }
      segments.unshift(current.slug);
    }
    return `/${segments.join('/')}`;
  };
  return { repository, pages: { ancestorsOf, pathOf } };
}

const section = {
  filters: ['category'],
  pages: {
    article: { fields: { teaser: 'summary', date: 'date', category: 'category', image: 'image' }, returned: ['date', 'tags'] },
    default: { fields: { description: 'summary' } }
  },
  items: {
    text: { fields: { headline: 'title', bodytext: 'text' } },
    container: { fields: { label: 'text' } }
  }
};

const root = { id: 'root', isRoot: true, slug: '', name: 'Home', locale: 'en-US', type: 'default' };
const energy = { id: 'energy', parent: 'root', slug: 'energy', name: 'Energy', navigation: { section: true }, type: 'default' };
const article = {
  id: 'article',
  parent: 'energy',
  slug: 'heat',
  name: 'Heat',
  type: 'article',
  metadata: { title: 'Heat pumps explained', description: 'Meta description' },
  data: {
    teaser: '<p>All about <b>heat</b> pumps</p>',
    date: '2026-12-01',
    category: 'technology',
    image: { src: 'https://cdn.example/heat.jpg', alt: '' },
    tags: ['heat', 'energy'],
    secret: 'not mapped'
  }
};

describe('Documents of pages', () => {
  test('a page of a named type: id, type, locale, address, section and mapped fields', async () => {
    const { repository, pages } = contentOf({ pages: [root, energy, article] });
    const builder = new DocumentBuilder({ section, repository, pages });

    expect(await builder.pageDocument('article')).toEqual({
      key: 'page:article',
      kind: 'page',
      id: 'article',
      type: 'article',
      locale: 'en-US',
      address: '/energy/heat',
      section: 'energy',
      title: 'Heat pumps explained',
      text: '',
      summary: 'All about heat pumps',
      date: '2026-12-01',
      image: 'https://cdn.example/heat.jpg',
      filters: { category: ['technology'] },
      fields: { date: '2026-12-01', tags: ['heat', 'energy'] },
      files: []
    });
  });

  test('the text of nested items, depth first, without markup; references and items of other types are not followed', async () => {
    const { repository, pages } = contentOf({
      pages: [root, energy, article],
      items: [
        { id: 'c1', type: 'container', data: { label: 'Overview' } },
        { id: 't1', type: 'text', data: { headline: 'Air', bodytext: '<p>Heat <b>pumps</b></p>' } },
        { id: 'w1', type: 'widget', data: { bodytext: 'not named' } },
        { id: 't2', type: 'text', data: { headline: 'Inside a widget', bodytext: 'still text of the page' } },
        { id: 't3', type: 'text', data: { headline: 'Ground', bodytext: 'Probes' } },
        { id: 'news', type: 'text', data: { headline: 'Independent', bodytext: 'referenced only' } }
      ],
      slots: {
        'page:article': { main: [{ item: 'c1' }, { item: 't3' }], aside: [{ ref: 'news' }] },
        'item:c1': { items: [{ item: 't1' }, { item: 'w1' }] },
        'item:w1': { inner: [{ item: 't2' }] }
      }
    });
    const builder = new DocumentBuilder({ section, repository, pages });

    const document = await builder.pageDocument('article');

    expect(document.text).toBe(['Overview', 'Air', 'Heat pumps', 'Inside a widget', 'still text of the page', 'Ground', 'Probes'].join('\n'));
    expect(document.text).not.toContain('<');
    expect(document.text).not.toContain('referenced only');
    expect(document.text).not.toContain('not named');
  });

  test('a page without a section and without a mapped title takes its metadata title or its name', async () => {
    const page = { id: 'plain', parent: 'root', slug: 'plain', name: 'Plain page', type: 'default', data: {} };
    const titled = { id: 'titled', parent: 'root', slug: 'titled', name: 'Name', type: 'default', metadata: { title: 'Meta title', description: 'About' } };
    const { repository, pages } = contentOf({ pages: [root, page, titled] });
    const builder = new DocumentBuilder({ section, repository, pages });

    const plain = await builder.pageDocument('plain');
    expect(plain).toMatchObject({ section: null, title: 'Plain page', locale: 'en-US', address: '/plain', filters: {}, fields: {} });
    expect(plain.summary).toBeUndefined();
    expect(await builder.pageDocument('titled')).toMatchObject({ title: 'Meta title', summary: 'About' });
  });

  test('a page itself starting a section is its own section; without any locale the locale is null', async () => {
    const lonelyRoot = { ...root, locale: undefined, navigation: { section: true } };
    const { repository, pages } = contentOf({ pages: [lonelyRoot] });
    const builder = new DocumentBuilder({ section, repository, pages });

    expect(await builder.pageDocument('root')).toMatchObject({ section: 'root', locale: null, address: '/' });
  });

  test('no document for a page of a type not named, a page without address or an unknown page', async () => {
    const other = { id: 'other', parent: 'root', slug: 'other', name: 'Other', type: 'landing' };
    const noSlug = { id: 'noslug', parent: 'root', name: 'No slug', type: 'default' };
    const { repository, pages } = contentOf({ pages: [root, other, noSlug] });
    const builder = new DocumentBuilder({ section, repository, pages });

    expect(await builder.pageDocument('other')).toBeNull();
    expect(await builder.pageDocument('noslug')).toBeNull();
    expect(await builder.pageDocument('missing')).toBeNull();
  });

  test('no document for a redirect page, which has no content of its own', async () => {
    const careers = { id: 'careers', parent: 'root', slug: 'careers', name: 'Careers', redirect: { firstChild: true } };
    const { repository, pages } = contentOf({ pages: [root, careers] });
    const builder = new DocumentBuilder({ section, repository, pages });

    expect(await builder.pageDocument('careers')).toBeNull();
  });

  test('a page without type is of the type default', async () => {
    const untyped = { id: 'untyped', parent: 'root', slug: 'untyped', name: 'Untyped', data: { description: 'Described' } };
    const { repository, pages } = contentOf({ pages: [root, untyped] });
    const builder = new DocumentBuilder({ section, repository, pages });

    expect(await builder.pageDocument('untyped')).toMatchObject({ type: 'default', summary: 'Described' });
  });

  test('an item tree that refers to itself is read once', async () => {
    const { repository, pages } = contentOf({
      pages: [root, article],
      items: [{ id: 'loop', type: 'text', data: { bodytext: 'once' } }],
      slots: { 'page:article': { main: [{ item: 'loop' }] }, 'item:loop': { inner: [{ item: 'loop' }] } }
    });
    const builder = new DocumentBuilder({ section, repository, pages });

    expect((await builder.pageDocument('article')).text).toBe('once');
  });
});

const digest = character => character.repeat(64);
const pdf = digest('a');
const image = digest('b');

/** A file store over a map of stored files and a list of references { kind, id, digest }. */
function filesOf(stored, references) {
  return {
    get: wanted => (stored[wanted] ? { digest: wanted, type: stored[wanted] } : null),
    referrers: wanted => references.filter(reference => reference.digest === wanted).map(({ kind, id }) => ({ kind, id }))
  };
}

describe('Documents of independent items', () => {
  const itemSection = {
    filters: ['category'],
    items: {
      news: { fields: { headline: 'title', bodytext: 'text', date: 'date', category: 'category' }, returned: ['author'] },
      text: { fields: { bodytext: 'text' } }
    }
  };

  test('an independent item of a named type: id, type, mapped fields, the text of its own items; no locale, address or section', async () => {
    const { repository, pages } = contentOf({
      items: [
        { id: 'n1', type: 'news', name: 'News entry', data: { headline: 'Wind <i>farm</i>', bodytext: '<p>Opened</p>', date: '2026-11-30', category: 'energy', author: 'Press office' } },
        { id: 'n1-text', type: 'text', data: { bodytext: 'More details' } }
      ],
      slots: { 'item:n1': { body: [{ item: 'n1-text' }] } }
    });
    const builder = new DocumentBuilder({ section: itemSection, repository, pages });

    expect(await builder.itemDocument('n1')).toEqual({
      key: 'item:n1',
      kind: 'item',
      id: 'n1',
      type: 'news',
      locale: null,
      address: null,
      section: null,
      title: 'Wind farm',
      text: 'Opened\nMore details',
      date: '2026-11-30',
      filters: { category: ['energy'] },
      fields: { author: 'Press office' },
      files: []
    });
  });

  test('takes the name as title; no document for an embedded item, an item of a type not named or an unknown item', async () => {
    const { repository, pages } = contentOf({
      pages: [root],
      items: [
        { id: 'plain', type: 'text', name: 'Plain text', data: { bodytext: 'x' } },
        { id: 'inside', type: 'text', data: { bodytext: 'y' } },
        { id: 'other', type: 'widget', data: {} }
      ],
      slots: { 'page:root': { main: [{ item: 'inside' }] } }
    });
    const builder = new DocumentBuilder({ section: itemSection, repository, pages });

    expect(await builder.itemDocument('plain')).toMatchObject({ title: 'Plain text', text: 'x' });
    expect(await builder.itemDocument('inside')).toBeNull();
    expect(await builder.itemDocument('other')).toBeNull();
    expect(await builder.itemDocument('missing')).toBeNull();
  });
});

describe('Documents of files', () => {
  const fileSection = {
    pages: { default: { fields: { description: 'summary' }, files: ['attachment'] } },
    items: { download: { fields: { label: 'text' }, files: ['files.file'] } }
  };
  const de = { ...root, locale: 'de-DE', navigation: { section: true } };

  test('content lists the files at the fields named for file text, its own and those of its items', async () => {
    const page = { id: 'p', parent: 'root', slug: 'p', name: 'P', type: 'default', data: { attachment: `/files/${pdf}/Report%202026.pdf`, other: `/files/${image}/x.jpg` } };
    const { repository, pages } = contentOf({
      pages: [de, page],
      items: [{ id: 'd', type: 'download', data: { label: 'Downloads', files: [{ file: `/files/${image}/photo.jpg` }, { file: `<a href="/files/${pdf}/again.pdf">` }] } }],
      slots: { 'page:p': { main: [{ item: 'd' }] } }
    });
    const builder = new DocumentBuilder({ section: fileSection, repository, pages });

    expect((await builder.pageDocument('p')).files).toEqual([
      { digest: pdf, address: `/files/${pdf}/Report%202026.pdf` },
      { digest: image, address: `/files/${image}/photo.jpg` }
    ]);
  });

  test('a file listed by indexed content has a document naming that content, with the locale and section it shares', async () => {
    const one = { id: 'one', parent: 'root', slug: 'one', name: 'One', type: 'default', data: { attachment: `/files/${pdf}/Report%202026.pdf` } };
    const two = { id: 'two', parent: 'root', slug: 'two', name: 'Two', type: 'default' };
    const { repository, pages } = contentOf({
      pages: [de, one, two],
      items: [{ id: 'd', type: 'download', data: { files: [{ file: `/files/${pdf}/other-name.pdf` }] } }],
      slots: { 'page:two': { main: [{ item: 'd' }] } }
    });
    const files = filesOf({ [pdf]: 'application/pdf' }, [
      { kind: 'page', id: 'one', digest: pdf },
      { kind: 'item', id: 'd', digest: pdf }
    ]);
    const builder = new DocumentBuilder({ section: fileSection, repository, pages, files });

    expect(await builder.fileDocument(pdf)).toEqual({
      key: `file:${pdf}`,
      kind: 'file',
      id: pdf,
      type: 'application/pdf',
      locale: 'de-DE',
      address: `/files/${pdf}/Report%202026.pdf`,
      section: 'root',
      title: 'Report 2026.pdf',
      text: '',
      filters: {},
      fields: {},
      files: [],
      refs: ['page:one', 'page:two'],
      referrers: [
        { key: 'page:one', address: '/one', title: 'One' },
        { key: 'page:two', address: '/two', title: 'Two' }
      ]
    });
  });

  test('locale and section are null when the content listing a file differs in them', async () => {
    const en = { id: 'en', parent: 'root', slug: 'en', name: 'EN', locale: 'en-US', type: 'default', data: { attachment: `/files/${pdf}/a.pdf` } };
    const plain = { id: 'plain', parent: 'root', slug: 'plain', name: 'DE', type: 'default', data: { attachment: `/files/${pdf}/a.pdf` } };
    const { repository, pages } = contentOf({ pages: [{ ...root, locale: 'de-DE' }, en, plain] });
    const files = filesOf({ [pdf]: 'application/pdf' }, [{ kind: 'page', id: 'en', digest: pdf }, { kind: 'page', id: 'plain', digest: pdf }]);
    const builder = new DocumentBuilder({ section: fileSection, repository, pages, files });

    expect(await builder.fileDocument(pdf)).toMatchObject({ locale: null, section: null, refs: ['page:en', 'page:plain'] });
  });

  test('no document for a file only referred to outside the named fields, by content not indexed, or not stored', async () => {
    const page = { id: 'p', parent: 'root', slug: 'p', name: 'P', type: 'default', data: { other: `/files/${image}/x.jpg` } };
    const landing = { id: 'l', parent: 'root', slug: 'l', name: 'L', type: 'landing', data: { attachment: `/files/${image}/x.jpg` } };
    const { repository, pages } = contentOf({ pages: [root, page, landing] });
    const files = filesOf({ [image]: 'image/jpeg' }, [{ kind: 'page', id: 'p', digest: image }, { kind: 'page', id: 'l', digest: image }]);
    const builder = new DocumentBuilder({ section: fileSection, repository, pages, files });

    expect(await builder.fileDocument(image)).toBeNull();
    expect(await builder.fileDocument(pdf)).toBeNull();
    expect(await new DocumentBuilder({ section: fileSection, repository, pages }).fileDocument(image)).toBeNull();
  });
});

describe('Values at a field path', () => {
  test('follows objects and lists', () => {
    const data = { a: { b: 'x' }, list: [{ file: 'one' }, { file: 'two' }, { other: 1 }], tags: ['p', 'q'] };
    expect(valuesAt(data, 'a.b')).toEqual({ values: ['x'], listed: false });
    expect(valuesAt(data, 'list.file')).toEqual({ values: ['one', 'two'], listed: true });
    expect(valuesAt(data, 'tags')).toEqual({ values: ['p', 'q'], listed: true });
    expect(valuesAt(data, 'a.c')).toEqual({ values: [], listed: false });
    expect(valuesAt(undefined, 'a')).toEqual({ values: [], listed: false });
  });
});
