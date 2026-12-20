/**
 * The page tree menus are computed from, kept between requests.
 *
 * Reading and parsing every page per request costs time in proportion to the size of the site.
 * The tree changes only when pages are written, so it is kept and rebuilt on the first request
 * after a page write. It holds lean pages: per page only what menus read, plus the values at the
 * paths the active set's menus put into their entries.
 *
 * Interface of a page tree cache:
 *   tree(valuePaths) -> Promise<MenuTree>  the tree of the current pages
 *   invalidate()                            marks the tree outdated; called after every page write
 *
 * Another backend (for instance one that shares the generation number between several instances)
 * implements the same two methods.
 */
import { MenuTree } from './menus.js';
import { valueAt } from './value-paths.js';

/** What menus read of every page, besides the value paths of the set's menus. */
const TREE_FIELDS = ['id', 'parent', 'slug', 'isRoot', 'name', 'navigation'];

/** Puts a value into a lean page at a path such as data.pageTitle.subtitle. */
function setAt(target, path, value) {
  const segments = path.split('.');
  let object = target;
  for (const segment of segments.slice(0, -1)) {
    if (!Object.hasOwn(object, segment) || object[segment] === null || typeof object[segment] !== 'object') {
      object[segment] = {};
    }
    object = object[segment];
  }
  object[segments[segments.length - 1]] = value;
}

/**
 * A page reduced to what menus read.
 * @param {Object} page - a stored page
 * @param {Array<string>} valuePaths - further paths to keep, e.g. data.pageTitle.subtitle
 */
export function leanPage(page, valuePaths) {
  const lean = {};
  for (const field of TREE_FIELDS) {
    if (page[field] !== undefined) {
      lean[field] = page[field];
    }
  }
  for (const path of ['metadata.title', 'type', ...valuePaths]) {
    const value = valueAt(page, path);
    if (value !== undefined) {
      setAt(lean, path, value);
    }
  }
  return lean;
}

/** The value paths the menus of a manifest put into their entries. */
export function menuValuePaths(declarations) {
  const paths = new Set();
  for (const declaration of Object.values(declarations || {})) {
    for (const path of Object.values((declaration && declaration.entryData) || {})) {
      paths.add(path);
    }
  }
  return [...paths].sort();
}

/**
 * Keeps the tree in the server process.
 *
 * A generation number counts the page writes. A tree is kept with the generation it was read at
 * and handed out only while no write has happened since. Requests that find the tree outdated
 * share one rebuild if it was started at the current generation; a rebuild that a write
 * overtook is still handed to the requests that were waiting for it, which began before that
 * write, but it is not kept.
 */
export class MemoryPageTreeCache {
  /**
   * @param {{ listPages: () => Promise<Array<Object>> }} repository
   */
  constructor(repository) {
    this.repository = repository;
    this.generation = 0;
    // { generation, key, tree }
    this.kept = null;
    // { generation, key, promise }
    this.rebuilding = null;
  }

  invalidate() {
    this.generation += 1;
  }

  /**
   * @param {Array<string>} [valuePaths] - the paths the active set's menus read, see menuValuePaths
   * @returns {Promise<MenuTree>}
   */
  async tree(valuePaths = []) {
    const key = valuePaths.join('\n');
    const generation = this.generation;
    if (this.kept && this.kept.generation === generation && this.kept.key === key) {
      return this.kept.tree;
    }
    if (this.rebuilding && this.rebuilding.generation === generation && this.rebuilding.key === key) {
      return this.rebuilding.promise;
    }
    const rebuild = { generation, key, promise: this.rebuild(generation, key, valuePaths) };
    this.rebuilding = rebuild;
    const done = () => {
      if (this.rebuilding === rebuild) {
        this.rebuilding = null;
      }
    };
    rebuild.promise.then(done, done);
    return rebuild.promise;
  }

  async rebuild(generation, key, valuePaths) {
    const pages = await this.repository.listPages();
    const tree = new MenuTree(pages.map(page => leanPage(page, valuePaths)));
    if (this.generation === generation) {
      this.kept = { generation, key, tree };
    }
    return tree;
  }
}
