/**
 * Menus a template set declares in its manifest, derived from the page tree.
 *
 * A menu is a `tree` (the pages below a start page, to a depth), a `breadcrumb` (the pages from a
 * start page down to the current page) or a `list` (page references and links that a page carries
 * in its navigation, valid below it). A tree or breadcrumb starts at the root, at the section of
 * the current page (the nearest page at or above it whose navigation marks it as the start of a
 * section), or at a page given by its path. Entries carry the server's fields (title, path, level,
 * active, current, children; in a list title, path, active, current, external), which the
 * declaration can rename, and further values of the page it names. The entries of the first level
 * can be wrapped in an object under a key, as a bundle's templates read them; a wrapped menu
 * without entries is null. Flags that are false are left out.
 *
 * A `languages` menu lists the translation group of the current page: the page a translation
 * names in `translationOf` and every page that names it. Its entries carry title, path, locale, the
 * language of the locale (`de` for `de-DE`) and current, ordered by the site's locales.
 *
 * Every menu may state a least number of first-level entries (`minEntries`); with fewer it counts
 * as a menu without entries. A wrapped menu may state fixed values (`values`) that its wrapping
 * object carries next to the entries.
 */
import { valueAt, VALUE_PATH } from './value-paths.js';

/** The fields of an entry as the server names them. */
export const ENTRY_FIELDS = ['title', 'path', 'level', 'active', 'current', 'children'];

/** The fields of an entry of a list menu as the server names them. */
export const LIST_ENTRY_FIELDS = ['title', 'path', 'active', 'current', 'external'];

/** The fields of an entry of a languages menu as the server names them. */
export const LANGUAGE_ENTRY_FIELDS = ['title', 'path', 'locale', 'language', 'current'];

const KINDS = ['tree', 'breadcrumb', 'list', 'languages'];

const FIELDS_BY_KIND = { list: LIST_ENTRY_FIELDS, languages: LANGUAGE_ENTRY_FIELDS };
const fieldsOf = kind => FIELDS_BY_KIND[kind] || ENTRY_FIELDS;

/** Options and the check of each value; `only` names the kinds an option belongs to. */
const OPTIONS = {
  kind: { check: value => KINDS.includes(value) || `must be one of: ${KINDS.join(', ')}` },
  start: { only: ['tree', 'breadcrumb'], check: value => value === 'root' || value === 'section' || isPagePath(value) || 'must be root, section or the path of a page, such as /about' },
  depth: { only: ['tree'], check: value => (Number.isInteger(value) && value >= 1) || 'must be an integer of at least 1' },
  maxEntries: { only: ['tree', 'list'], check: value => (Number.isInteger(value) && value >= 1) || 'must be an integer of at least 1' },
  minEntries: { check: value => (Number.isInteger(value) && value >= 1) || 'must be an integer of at least 1' },
  fromLevel: { only: ['breadcrumb'], check: value => (Number.isInteger(value) && value >= 0) || 'must be an integer of at least 0' },
  firstLevel: { only: ['tree', 'breadcrumb'], check: value => (Number.isInteger(value) && value >= 0) || 'must be an integer of at least 0' },
  hidden: { only: ['breadcrumb'], check: value => value === 'show' || value === 'skip' || 'must be show or skip' },
  list: { only: ['list'], check: value => (typeof value === 'string' && value !== '') || 'must be the name of a menu list' },
  entries: { check: value => (typeof value === 'string' && value !== '') || 'must be a non-empty string' },
  fields: { check: value => isPlainObject(value) || 'must be an object of field names and new names' },
  entryData: { check: value => isPlainObject(value) || 'must be an object of entry keys and paths' },
  values: { check: checkValues }
};

/** Fixed values of a wrapped menu: an object of names and texts, numbers or booleans. */
function checkValues(value) {
  if (!isPlainObject(value)) {
    return 'must be an object of names and values';
  }
  const notPlain = Object.entries(value)
    .filter(([, item]) => !['string', 'number', 'boolean'].includes(typeof item) || (typeof item === 'number' && !Number.isFinite(item)))
    .map(([name]) => name);
  return notPlain.length === 0 || `${notPlain.join(', ')}: a value must be a text, a number or a boolean`;
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isPagePath(value) {
  return typeof value === 'string' && /^\/[^?#]*$/.test(value);
}

/**
 * Checks the menus of a manifest.
 * @param {*} menus - the manifest entry `menus`
 * @returns {Array<string>} problems, each naming the menu
 */
export function checkMenus(menus) {
  if (!isPlainObject(menus)) {
    return ['manifest entry "menus" must be an object of menu names and declarations'];
  }
  const problems = [];
  for (const [name, declaration] of Object.entries(menus)) {
    const problem = message => problems.push(`menu "${name}": ${message}`);
    if (name === '') {
      problems.push('a menu name must not be empty');
      continue;
    }
    if (!isPlainObject(declaration)) {
      problem('must be an object');
      continue;
    }
    if (declaration.kind === undefined) {
      problem('kind is missing');
    }
    for (const [option, value] of Object.entries(declaration)) {
      if (!Object.hasOwn(OPTIONS, option)) {
        problem(`unknown option ${option}`);
        continue;
      }
      const { only, check } = OPTIONS[option];
      if (only && KINDS.includes(declaration.kind) && !only.includes(declaration.kind)) {
        problem(`option ${option} applies only to a ${only.join(' or ')} menu`);
        continue;
      }
      const result = check(value);
      if (result !== true) {
        problem(`${option} ${result}`);
      }
    }
    problems.push(...checkShape(declaration).map(message => `menu "${name}": ${message}`));
    problems.push(...checkWrapper(declaration).map(message => `menu "${name}": ${message}`));
  }
  return problems;
}

/** Checks fixed values against the wrapping: they need `entries` and must not take its name. */
function checkWrapper(declaration) {
  if (declaration.values === undefined) {
    return [];
  }
  if (typeof declaration.entries !== 'string' || declaration.entries === '') {
    return ['option values applies only to a menu that wraps its entries (entries)'];
  }
  if (isPlainObject(declaration.values) && Object.hasOwn(declaration.values, declaration.entries)) {
    return [`values: the value ${declaration.entries} would replace the entries`];
  }
  return [];
}

/** Checks entryData and fields against each other: keys, paths and the resulting names. */
function checkShape(declaration) {
  const messages = [];
  const serverFields = fieldsOf(declaration.kind);
  const entryData = isPlainObject(declaration.entryData) ? declaration.entryData : {};
  for (const [key, path] of Object.entries(entryData)) {
    if (key === '' || serverFields.includes(key)) {
      messages.push(`entryData key "${key}" must be non-empty and not one of: ${serverFields.join(', ')}`);
    } else if (typeof path !== 'string' || !VALUE_PATH.test(path)) {
      messages.push(`entryData ${key}: path must be id, type, or data or metadata followed by property names`);
    }
  }
  if (!isPlainObject(declaration.fields)) {
    return messages;
  }
  const known = [...serverFields, ...Object.keys(entryData)];
  for (const [field, renamed] of Object.entries(declaration.fields)) {
    if (!known.includes(field)) {
      messages.push(`fields: entries have no field ${field}`);
    } else if (typeof renamed !== 'string' || renamed === '') {
      messages.push(`fields: the new name of ${field} must be a non-empty string`);
    }
  }
  const names = known.map(field => (typeof declaration.fields[field] === 'string' ? declaration.fields[field] : field));
  const twice = names.filter((name, index) => names.indexOf(name) !== index);
  if (twice.length) {
    messages.push(`fields: two fields would be named ${[...new Set(twice)].join(', ')}`);
  }
  return messages;
}

/**
 * The page tree in the form menus need: pages by id, visible and all children in order, paths.
 */
export class MenuTree {
  /**
   * @param {Array<Object>} pages - the stored pages, in the order they were first stored
   */
  constructor(pages) {
    this.byId = new Map(pages.map(page => [page.id, page]));
    this.root = pages.find(page => page.isRoot === true) || null;
    const storage = new Map(pages.map((page, index) => [page.id, index]));
    const byParent = new Map();
    for (const page of pages) {
      if (page.isRoot !== true && page.parent !== undefined) {
        if (!byParent.has(page.parent)) {
          byParent.set(page.parent, []);
        }
        byParent.get(page.parent).push(page);
      }
    }
    // By position; pages without one after those with one, in the order they were first stored
    const rank = page => (Number.isInteger(page.navigation && page.navigation.position) ? page.navigation.position : Infinity);
    for (const children of byParent.values()) {
      children.sort((a, b) => (rank(a) - rank(b)) || (storage.get(a.id) - storage.get(b.id)));
    }
    this.byParent = byParent;
    this.paths = new Map();
    if (this.root) {
      this.assignPaths(this.root, '/');
    }
    this.byPath = new Map([...this.paths].map(([id, path]) => [path, this.byId.get(id)]));
    // Translation groups: original id -> the pages that name it, in the order they were first stored
    this.translations = new Map();
    for (const page of pages) {
      if (typeof page.translationOf === 'string' && page.translationOf !== page.id) {
        if (!this.translations.has(page.translationOf)) {
          this.translations.set(page.translationOf, []);
        }
        this.translations.get(page.translationOf).push(page);
      }
    }
  }

  /**
   * The translation group of a page: its original (the page it names, or itself) if stored, and
   * every page naming the original. Translations of translations are not followed.
   * @returns {Array<Object>} pages
   */
  groupOf(id) {
    const page = this.byId.get(id);
    if (!page) {
      return [];
    }
    const originalId = typeof page.translationOf === 'string' && page.translationOf !== page.id ? page.translationOf : page.id;
    const original = this.byId.get(originalId);
    return [...(original ? [original] : []), ...(this.translations.get(originalId) || [])];
  }

  /** The locale of a page, or of its nearest ancestor that has one; undefined if none has. */
  localeOf(id) {
    const line = this.lineOf(id);
    const pages = line.length ? line : [this.byId.get(id)].filter(Boolean);
    for (let index = pages.length - 1; index >= 0; index -= 1) {
      if (pages[index].locale !== undefined) {
        return pages[index].locale;
      }
    }
    return undefined;
  }

  assignPaths(page, path) {
    this.paths.set(page.id, path);
    for (const child of this.byParent.get(page.id) || []) {
      // A page without a slug below the root cannot be reached; neither can the pages below it
      if (child.slug && !this.paths.has(child.id)) {
        this.assignPaths(child, path === '/' ? `/${child.slug}` : `${path}/${child.slug}`);
      }
    }
  }

  /** The pages from the root down to a page, or an empty list for a page not reachable from it. */
  lineOf(id) {
    const line = [];
    const seen = new Set();
    let page = this.byId.get(id);
    while (page && !seen.has(page.id)) {
      seen.add(page.id);
      line.unshift(page);
      if (page.isRoot === true) {
        return line;
      }
      page = this.byId.get(page.parent);
    }
    return [];
  }

  /** The reachable children of a page in menu order, also those hidden from menus. */
  childrenOf(id) {
    return (this.byParent.get(id) || []).filter(page => this.paths.has(page.id));
  }

  /** The children of a page that menus list: reachable and not hidden. */
  visibleChildren(id) {
    return this.childrenOf(id).filter(page => !(page.navigation && page.navigation.hidden === true));
  }
}

/**
 * The menus a manifest declares, for a page.
 * @param {Object} declarations - the manifest entry `menus`, already checked
 * @param {MenuTree} tree
 * @param {string|null} currentId - the page being rendered; null for an item rendered by id
 * @param {{ locales?: Array<string> }} [options] - locales: the site's locales, in the order
 *   languages menus list them
 * @returns {Object} menu name -> menu
 */
export function buildMenus(declarations, tree, currentId, { locales = [] } = {}) {
  const line = currentId ? tree.lineOf(currentId) : [];
  const menus = {};
  for (const [name, declaration] of Object.entries(declarations || {})) {
    let entries;
    if (declaration.kind === 'languages') {
      entries = languageEntries(declaration, tree, currentId, locales);
    } else if (declaration.kind === 'list') {
      entries = listEntries(declaration, name, tree, line);
    } else {
      const start = startOf(declaration.start, tree, line);
      entries = declaration.kind === 'tree'
        ? treeEntries(declaration, tree, start, line)
        : breadcrumbEntries(declaration, tree, start, line);
    }
    // Fewer entries than the menu needs count as none
    if (declaration.minEntries && entries.length < declaration.minEntries) {
      entries = [];
    }
    // A wrapped menu without entries is null, so that a template can test it as false
    if (declaration.entries) {
      menus[name] = entries.length ? { ...declaration.values, [declaration.entries]: entries } : null;
    } else {
      menus[name] = entries;
    }
  }
  return menus;
}

/**
 * The entries of a list menu: the list of its name on the nearest page at or above the current
 * page; for an item rendered by id, the root's list.
 */
function listEntries(declaration, name, tree, line) {
  const listName = declaration.list || name;
  const carries = page => page && page.navigation && isPlainObject(page.navigation.menus)
    && Array.isArray(page.navigation.menus[listName]);
  const holder = line.length ? [...line].reverse().find(carries) : (carries(tree.root) ? tree.root : null);
  if (!holder) {
    return [];
  }
  const onLine = new Set(line.map(page => page.id));
  const current = line.length ? line[line.length - 1].id : null;
  const entries = holder.navigation.menus[listName].flatMap(item => {
    let entry;
    if (typeof item.url === 'string') {
      entry = renamed(declaration, { title: item.title, path: item.url, external: true });
    } else {
      const page = tree.byId.get(item.page);
      if (!page || !tree.paths.has(page.id)) {
        return [];
      }
      entry = entryOf(declaration, tree, page, { active: onLine.has(page.id), current: page.id === current, title: item.title });
    }
    for (const [key, value] of Object.entries(isPlainObject(item.values) ? item.values : {})) {
      if (!Object.hasOwn(entry, key)) {
        entry[key] = value;
      }
    }
    return [entry];
  });
  return declaration.maxEntries ? entries.slice(0, declaration.maxEntries) : entries;
}

/**
 * The entries of a languages menu: the reachable pages of the current page's translation group,
 * ordered by the position of their locale in the site's locales, then by locale name; pages of
 * the same locale by path.
 */
function languageEntries(declaration, tree, currentId, locales) {
  if (!currentId) {
    return [];
  }
  const rank = locale => {
    const index = locales.indexOf(locale);
    return index < 0 ? locales.length : index;
  };
  return tree.groupOf(currentId)
    .filter(page => tree.paths.has(page.id))
    .map(page => ({ page, locale: tree.localeOf(page.id), path: tree.paths.get(page.id) }))
    .sort((a, b) => (rank(a.locale) - rank(b.locale))
      || String(a.locale ?? '').localeCompare(String(b.locale ?? ''))
      || a.path.localeCompare(b.path))
    .map(({ page, locale }) => {
      const entry = entryOf({ ...declaration, fields: {} }, tree, page, { current: page.id === currentId });
      const ordered = { title: entry.title, path: entry.path };
      if (locale !== undefined) {
        ordered.locale = locale;
        ordered.language = languageOf(locale);
      }
      return renamed(declaration, { ...ordered, ...entry });
    });
}

/** The primary language subtag of a locale, in lower case: `de` for `de-DE`, `pt` for `pt_BR`. */
function languageOf(locale) {
  return String(locale).split(/[-_]/)[0].toLowerCase();
}

function startOf(start = 'root', tree, line) {
  if (start === 'root') {
    return tree.root;
  }
  if (start === 'section') {
    const section = [...line].reverse().find(page => page.navigation && page.navigation.section === true);
    return section || tree.root;
  }
  return tree.byPath.get(start.length > 1 ? start.replace(/\/+$/, '') : start) || null;
}

function treeEntries(declaration, tree, start, line) {
  if (!start) {
    return [];
  }
  const depth = declaration.depth || 1;
  const firstLevel = declaration.firstLevel ?? 1;
  const onLine = new Set(line.map(page => page.id));
  const current = line.length ? line[line.length - 1].id : null;
  const level = (parent, index) => {
    let pages = tree.visibleChildren(parent.id);
    if (index === 0 && declaration.maxEntries) {
      pages = pages.slice(0, declaration.maxEntries);
    }
    return pages.map(page => entryOf(declaration, tree, page, {
      level: firstLevel + index,
      active: onLine.has(page.id),
      current: page.id === current,
      children: index + 1 < depth ? level(page, index + 1) : []
    }));
  };
  return level(start, 0);
}

function breadcrumbEntries(declaration, tree, start, line) {
  const from = start ? line.findIndex(page => page.id === start.id) : -1;
  if (from < 0) {
    return [];
  }
  const firstLevel = declaration.firstLevel ?? 1;
  const current = line[line.length - 1];
  // Start page and fromLevel count the levels of the tree; hidden pages are skipped after that
  const shown = line.slice(from + (declaration.fromLevel || 0))
    .filter(page => declaration.hidden !== 'skip' || !(page.navigation && page.navigation.hidden === true));
  return shown.map((page, index) => entryOf(declaration, tree, page, {
    level: firstLevel + index,
    active: true,
    current: page === current
  }));
}

/** An entry with the server's fields and the further values, renamed as the declaration says. */
function entryOf(declaration, tree, page, { level, active, current, children, title }) {
  const navigation = page.navigation || {};
  const entry = {
    title: title || navigation.title || (page.metadata && page.metadata.title) || page.name || ''
  };
  if (level !== undefined) {
    entry.level = level;
  }
  if (tree.paths.has(page.id)) {
    entry.path = tree.paths.get(page.id);
  }
  if (active) {
    entry.active = true;
  }
  if (current) {
    entry.current = true;
  }
  if (children !== undefined) {
    entry.children = children;
  }
  for (const [key, path] of Object.entries(declaration.entryData || {})) {
    const value = valueAt(page, path);
    if (value !== undefined) {
      entry[key] = value;
    }
  }
  return renamed(declaration, entry);
}

/** An entry with its fields renamed as the declaration says. */
function renamed(declaration, entry) {
  const fields = declaration.fields || {};
  return Object.fromEntries(Object.entries(entry).map(([field, value]) => [fields[field] || field, value]));
}
