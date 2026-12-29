/**
 * Builds search index documents from stored content, as the search section of the set configures.
 *
 * A document:
 *   { key, kind: 'page'|'item'|'file', id, type, locale, address, section,
 *     title, text, summary, date, image, filters: { name: [values] }, fields: { path: value },
 *     files: [{ digest, address }], refs: [keys] }
 *
 * - A page document takes the page's mapped fields and the text of the items in its item tree whose
 *   types the section names, depth first; embedded items are followed, references to independent
 *   items are not (they have documents of their own). Shared data is never included.
 * - Of an item in a page's tree, every mapped field that holds text (title, text, summary) goes into
 *   the page's text; dates, images and filters of such items are not taken.
 * - Without a mapped title a page takes its metadata title, then its name; without a mapped summary
 *   its metadata description. An item takes its name as title.
 * - `section` is the id of the nearest page, the page itself included, that starts a section.
 * - Rich text is reduced to its visible text.
 * - An independent item of a named type has a document of its own, without address, section and
 *   locale (items have none; such documents match queries in any locale). Its embedded items add
 *   their text as for pages.
 * - `files` lists the managed files referred to at the fields the section names for file text, of
 *   the content itself and of the items in its tree. A file has a document of its own as long as
 *   indexed content lists it: kind file, the digest as id, the media type as type, its address, its
 *   name as title, the keys of the content listing it under `refs` (with address and title under
 *   `referrers`), and the locale and section those share (null if they differ). Its text is left to
 *   an engine that extracts it.
 */
import { plainText } from './plain-text.js';
import { digestsIn } from '../files/file-references.js';

const TEXT_FIELDS = ['title', 'text', 'summary'];

const isPlainObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * The values at a dotted path; a path that passes a list collects from each entry.
 * @returns {{ values: Array<*>, listed: boolean }} listed: whether the path passed a list
 */
export function valuesAt(data, path) {
  let current = [data];
  let listed = false;
  for (const part of path.split('.')) {
    const next = [];
    for (const value of current) {
      const entries = Array.isArray(value) ? value : [value];
      listed = listed || Array.isArray(value);
      for (const entry of entries) {
        if (isPlainObject(entry) && entry[part] !== undefined && entry[part] !== null) {
          next.push(entry[part]);
        }
      }
    }
    current = next;
  }
  const values = current.flatMap(value => {
    if (Array.isArray(value)) {
      listed = true;
      return value.filter(entry => entry !== undefined && entry !== null);
    }
    return [value];
  });
  return { values, listed };
}

/** The text of a value: rich text reduced to visible text, numbers as written. */
function textOf(value) {
  if (typeof value === 'string') {
    return plainText(value);
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return '';
}

/** The address of an image value: a text, or an object's `src`. */
function imageOf(value) {
  if (typeof value === 'string') {
    return value;
  }
  return isPlainObject(value) && typeof value.src === 'string' ? value.src : undefined;
}

/** The managed files referred to by strings at a path, with the first address of each. */
function filesAt(data, path) {
  const found = [];
  for (const value of valuesAt(isPlainObject(data) ? data : {}, path).values) {
    if (typeof value !== 'string') {
      continue;
    }
    for (const digest of digestsIn(value)) {
      const address = value.match(new RegExp(`/files/${digest}/[^\\s"'<>)?#]*`));
      found.push({ digest, address: address ? address[0] : `/files/${digest}/` });
    }
  }
  return found;
}

/** A list of files with each digest once, the first address kept. */
function distinctFiles(files) {
  const byDigest = new Map();
  for (const file of files) {
    if (!byDigest.has(file.digest)) {
      byDigest.set(file.digest, file);
    }
  }
  return [...byDigest.values()];
}

/** The name of a file from its address, decoded; the digest if the address names none. */
function nameOfFile(address, digest) {
  const name = address.slice(`/files/${digest}/`.length);
  if (!name) {
    return digest;
  }
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
}

/** A filter value: scalars as text, without markup. */
function filterValueOf(value) {
  const text = textOf(value);
  return text === '' ? undefined : text;
}

/**
 * The index fields a declaration fills from data.
 * @returns {{ title?: string, text: Array<string>, summary?: string, date?: string, image?: string,
 *   filters: Object<string, Array<string>>, fields: Object<string, *> }}
 */
function mapFields(declaration, data, filterNames) {
  const mapped = { text: [], filters: {}, fields: {}, files: [] };
  const source = isPlainObject(data) ? data : {};
  for (const [path, indexField] of Object.entries(declaration.fields)) {
    const { values } = valuesAt(source, path);
    if (indexField === 'text') {
      mapped.text.push(...values.map(textOf).filter(Boolean));
    } else if (indexField === 'title' || indexField === 'summary') {
      const text = values.map(textOf).filter(Boolean).join(' ');
      if (text) {
        mapped[indexField] = text;
      }
    } else if (indexField === 'date') {
      const date = values.find(value => typeof value === 'string' || typeof value === 'number');
      if (date !== undefined) {
        mapped.date = String(date);
      }
    } else if (indexField === 'image') {
      const image = values.map(imageOf).find(Boolean);
      if (image) {
        mapped.image = image;
      }
    } else if (filterNames.includes(indexField)) {
      const filterValues = values.map(filterValueOf).filter(Boolean);
      if (filterValues.length) {
        mapped.filters[indexField] = [...new Set([...(mapped.filters[indexField] || []), ...filterValues])];
      }
    }
  }
  for (const path of declaration.files || []) {
    mapped.files.push(...filesAt(source, path));
  }
  for (const path of declaration.returned || []) {
    const { values, listed } = valuesAt(source, path);
    if (values.length) {
      mapped.fields[path] = listed ? values : values[0];
    }
  }
  return mapped;
}

export class DocumentBuilder {
  /**
   * @param {Object} options
   * @param {Object} options.section - the search section of the active set
   * @param {Object} options.repository - getItem(id), slotsOf(kind, id), getPage(id), holderOf(id)
   * @param {Object} options.pages - ancestorsOf(id), pathOf(id) (see PagesMiddleware)
   * @param {Object} [options.files] - get(digest), referrers(digest) (see FileStore); without it, no file documents
   */
  constructor({ section, repository, pages, files = null }) {
    this.section = section;
    this.repository = repository;
    this.pages = pages;
    this.files = files;
    this.filterNames = section.filters || [];
  }

  /** The declaration of a page or item type, or undefined if the section does not name it. */
  declarationOf(kind, type) {
    const group = kind === 'page' ? this.section.pages : this.section.items;
    return group && Object.hasOwn(group, type) ? group[type] : undefined;
  }

  /**
   * The document of a page, or null: for a page that is not stored, a redirect page, a page of a
   * type the section does not name, or without an address.
   */
  async pageDocument(id) {
    const page = await this.repository.getPage(id);
    if (!page || page.redirect !== undefined) {
      return null;
    }
    const type = page.type === undefined ? 'default' : page.type;
    const declaration = this.declarationOf('page', type);
    if (!declaration) {
      return null;
    }
    const address = await this.pages.pathOf(id);
    if (address === null) {
      return null;
    }
    const line = [page, ...await this.pages.ancestorsOf(id)];
    const withLocale = line.find(current => current.locale !== undefined);
    const section = line.find(current => current.navigation && current.navigation.section === true);
    const mapped = mapFields(declaration, page.data, this.filterNames);
    const tree = await this.tree('page', id, new Set());
    const text = [...mapped.text, ...tree.text];
    mapped.files.push(...tree.files);
    const metadata = isPlainObject(page.metadata) ? page.metadata : {};
    return this.document({
      kind: 'page',
      id,
      type,
      locale: withLocale ? withLocale.locale : null,
      address,
      section: section ? section.id : null,
      mapped,
      text,
      title: mapped.title || textOf(metadata.title) || textOf(page.name),
      summary: mapped.summary || textOf(metadata.description)
    });
  }

  /**
   * The document of an independent item, or null: for an item that is not stored, is embedded, or is
   * of a type the section does not name.
   */
  async itemDocument(id) {
    const item = await this.repository.getItem(id);
    if (!item || await this.repository.holderOf(id)) {
      return null;
    }
    const declaration = this.declarationOf('item', item.type);
    if (!declaration) {
      return null;
    }
    const mapped = mapFields(declaration, item.data, this.filterNames);
    const tree = await this.tree('item', id, new Set([id]));
    mapped.files.push(...tree.files);
    return this.document({
      kind: 'item',
      id,
      type: item.type,
      locale: null,
      address: null,
      section: null,
      mapped,
      text: [...mapped.text, ...tree.text],
      title: mapped.title || textOf(item.name),
      summary: mapped.summary
    });
  }

  /**
   * The document of a managed file, or null: for a file that is not stored or that no indexed
   * content lists at a field named for file text.
   */
  async fileDocument(digest) {
    const stored = this.files ? this.files.get(digest) : null;
    if (!stored) {
      return null;
    }
    const listing = [];
    const seen = new Set();
    for (const referrer of this.files.referrers(digest)) {
      const owner = await this.ownerOf(referrer);
      if (!owner || seen.has(owner.key)) {
        continue;
      }
      seen.add(owner.key);
      const document = owner.kind === 'page' ? await this.pageDocument(owner.id) : await this.itemDocument(owner.id);
      const file = document && document.files.find(entry => entry.digest === digest);
      if (file) {
        listing.push({ document, address: file.address });
      }
    }
    if (!listing.length) {
      return null;
    }
    listing.sort((a, b) => a.document.key.localeCompare(b.document.key));
    const shared = field => (new Set(listing.map(entry => entry.document[field])).size === 1 ? listing[0].document[field] : null);
    const address = listing[0].address;
    return {
      key: `file:${digest}`,
      kind: 'file',
      id: digest,
      type: stored.type,
      locale: shared('locale'),
      address,
      section: shared('section'),
      title: nameOfFile(address, digest),
      text: '',
      filters: {},
      fields: {},
      files: [],
      refs: listing.map(entry => entry.document.key),
      referrers: listing.map(({ document }) => ({ key: document.key, address: document.address, title: document.title }))
    };
  }

  /**
   * The page or independent item whose document a referrer of a file belongs to: an embedded item
   * belongs to the page or independent item at the top of its holders. Shared documents belong to none.
   * @param {{ kind: string, id: string }} referrer
   */
  async ownerOf(referrer) {
    let current = referrer;
    const seen = new Set();
    while (current && current.kind === 'item' && !seen.has(current.id)) {
      seen.add(current.id);
      const holder = await this.repository.holderOf(current.id);
      if (!holder) {
        break;
      }
      current = holder;
    }
    if (!current || (current.kind !== 'page' && current.kind !== 'item')) {
      return null;
    }
    return { kind: current.kind, id: current.id, key: `${current.kind}:${current.id}` };
  }

  /**
   * The text and files of the items in the tree below a page or item, depth first, of the types the
   * section names. References are not followed.
   * @returns {Promise<{ text: Array<string>, files: Array<{ digest: string, address: string }> }>}
   */
  async tree(kind, id, seen) {
    const text = [];
    const files = [];
    const slots = await this.repository.slotsOf(kind, id);
    for (const entries of Object.values(slots)) {
      for (const entry of entries) {
        if (!entry.item || seen.has(entry.item)) {
          continue;
        }
        seen.add(entry.item);
        const item = await this.repository.getItem(entry.item);
        if (!item) {
          continue;
        }
        const declaration = this.declarationOf('item', item.type);
        if (declaration) {
          const mapped = mapFields(declaration, item.data, this.filterNames);
          text.push(...TEXT_FIELDS.flatMap(field => (field === 'text' ? mapped.text : mapped[field] ? [mapped[field]] : [])));
          files.push(...mapped.files);
        }
        const below = await this.tree('item', item.id, seen);
        text.push(...below.text);
        files.push(...below.files);
      }
    }
    return { text, files };
  }

  document({ kind, id, type, locale, address, section, mapped, text, title, summary }) {
    const document = {
      key: `${kind}:${id}`,
      kind,
      id,
      type,
      locale,
      address,
      section,
      title: title || '',
      text: text.join('\n'),
      filters: mapped.filters,
      fields: mapped.fields,
      files: distinctFiles(mapped.files)
    };
    if (summary) {
      document.summary = summary;
    }
    if (mapped.date !== undefined) {
      document.date = mapped.date;
    }
    if (mapped.image !== undefined) {
      document.image = mapped.image;
    }
    return document;
  }
}

export default DocumentBuilder;
