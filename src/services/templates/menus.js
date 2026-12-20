/**
 * Menus a template set declares in its manifest, derived from the page tree.
 *
 * A menu is a `tree` (the pages below a start page, to a depth) or a `breadcrumb` (the pages from a
 * start page down to the current page). It starts at the root, at the section of the current page
 * (the nearest page at or above it whose navigation marks it as the start of a section), or at a
 * page given by its path. Entries carry the server's fields (title, path, level, active, current,
 * children), which the declaration can rename, and further values of the page it names. The
 * entries of the first level can be wrapped in an object under a key, as a bundle's templates read
 * them. Flags that are false are left out.
 */
import { valueAt, VALUE_PATH } from './value-paths.js';

/** The fields of an entry as the server names them. */
export const ENTRY_FIELDS = ['title', 'path', 'level', 'active', 'current', 'children'];

const KINDS = ['tree', 'breadcrumb'];

/** Options and the check of each value; `only` names the kind an option belongs to. */
const OPTIONS = {
  kind: { check: value => KINDS.includes(value) || `must be one of: ${KINDS.join(', ')}` },
  start: { check: value => value === 'root' || value === 'section' || isPagePath(value) || 'must be root, section or the path of a page, such as /about' },
  depth: { only: 'tree', check: value => (Number.isInteger(value) && value >= 1) || 'must be an integer of at least 1' },
  maxEntries: { only: 'tree', check: value => (Number.isInteger(value) && value >= 1) || 'must be an integer of at least 1' },
  fromLevel: { only: 'breadcrumb', check: value => (Number.isInteger(value) && value >= 0) || 'must be an integer of at least 0' },
  firstLevel: { check: value => (Number.isInteger(value) && value >= 0) || 'must be an integer of at least 0' },
  entries: { check: value => (typeof value === 'string' && value !== '') || 'must be a non-empty string' },
  fields: { check: value => isPlainObject(value) || 'must be an object of field names and new names' },
  entryData: { check: value => isPlainObject(value) || 'must be an object of entry keys and paths' }
};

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
      if (only && KINDS.includes(declaration.kind) && declaration.kind !== only) {
        problem(`option ${option} applies only to a ${only} menu`);
        continue;
      }
      const result = check(value);
      if (result !== true) {
        problem(`${option} ${result}`);
      }
    }
    problems.push(...checkShape(declaration).map(message => `menu "${name}": ${message}`));
  }
  return problems;
}

/** Checks entryData and fields against each other: keys, paths and the resulting names. */
function checkShape(declaration) {
  const messages = [];
  const entryData = isPlainObject(declaration.entryData) ? declaration.entryData : {};
  for (const [key, path] of Object.entries(entryData)) {
    if (key === '' || ENTRY_FIELDS.includes(key)) {
      messages.push(`entryData key "${key}" must be non-empty and not one of: ${ENTRY_FIELDS.join(', ')}`);
    } else if (typeof path !== 'string' || !VALUE_PATH.test(path)) {
      messages.push(`entryData ${key}: path must be id, type, or data or metadata followed by property names`);
    }
  }
  if (!isPlainObject(declaration.fields)) {
    return messages;
  }
  const known = [...ENTRY_FIELDS, ...Object.keys(entryData)];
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

  /** The children of a page that menus list: reachable and not hidden. */
  visibleChildren(id) {
    return (this.byParent.get(id) || [])
      .filter(page => this.paths.has(page.id) && !(page.navigation && page.navigation.hidden === true));
  }
}

/**
 * The menus a manifest declares, for a page.
 * @param {Object} declarations - the manifest entry `menus`, already checked
 * @param {MenuTree} tree
 * @param {string|null} currentId - the page being rendered; null for an item rendered by id
 * @returns {Object} menu name -> menu
 */
export function buildMenus(declarations, tree, currentId) {
  const line = currentId ? tree.lineOf(currentId) : [];
  const menus = {};
  for (const [name, declaration] of Object.entries(declarations || {})) {
    const start = startOf(declaration.start, tree, line);
    const entries = declaration.kind === 'tree'
      ? treeEntries(declaration, tree, start, line)
      : breadcrumbEntries(declaration, tree, start, line);
    menus[name] = declaration.entries ? { [declaration.entries]: entries } : entries;
  }
  return menus;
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
  return line.slice(from + (declaration.fromLevel || 0)).map((page, index, pages) => entryOf(declaration, tree, page, {
    level: firstLevel + index,
    active: true,
    current: index === pages.length - 1
  }));
}

/** An entry with the server's fields and the further values, renamed as the declaration says. */
function entryOf(declaration, tree, page, { level, active, current, children }) {
  const navigation = page.navigation || {};
  const entry = {
    title: navigation.title || (page.metadata && page.metadata.title) || page.name || '',
    level
  };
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
  const fields = declaration.fields || {};
  return Object.fromEntries(Object.entries(entry).map(([field, value]) => [fields[field] || field, value]));
}
