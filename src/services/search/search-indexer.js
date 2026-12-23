/**
 * Turns content writes into entries of the search queue (see change-notifying-repository.js for the
 * changes and search-queue.js for the queue). It decides only which documents may have changed;
 * the worker builds them from the current content when it sends them, and removes a document whose
 * content is gone or no longer indexed.
 *
 * - A written page queues its document. When what its descendants take from it changed (parent,
 *   slug or root flag: their address; locale; section start), their documents are queued too.
 * - A removed page queues the removal of its document.
 * - A written or removed independent item queues its document or its removal. Pages that select or
 *   refer to it are not queued: selections and references are not part of their text.
 * - Shared documents are not indexed and queue nothing.
 * - Removing all content queues a rebuild (`all`).
 * - Documents of files are queued by the worker, which knows the files a document listed before
 *   and after it is sent.
 *
 * Nothing is queued while search is off.
 */

const INHERITED = [
  page => page.parent,
  page => page.slug,
  page => page.isRoot === true,
  page => page.locale,
  page => page.navigation && page.navigation.section === true
];

/** Whether descendants of a page take something different from it after a write. */
function descendantsChanged(before, after) {
  if (!before) {
    return false;
  }
  return INHERITED.some(read => read(before) !== read(after));
}

export class SearchIndexer {
  /**
   * @param {Object} options
   * @param {Object} options.queue - enqueue(key, operation) (see search-queue.js)
   * @param {Object} options.repository - childrenOf(id)
   * @param {function(): boolean} options.active - whether search is on: an engine and a search section
   * @param {Object} [options.logger]
   */
  constructor({ queue, repository, active, logger = null }) {
    this.queue = queue;
    this.repository = repository;
    this.active = active;
    this.logger = logger;
  }

  /**
   * Queues the documents a write may have changed. Never throws: a failure is logged, so that a
   * write is never refused because of search.
   * @param {{ method: string, args: Array<*>, before?: Object|null }} change
   */
  async changed(change) {
    if (!this.active() || !change) {
      return;
    }
    try {
      await this.queueFor(change);
    } catch (error) {
      if (this.logger) {
        this.logger.error(`Search: could not queue the ${change.method} write: ${error.message}`);
      }
    }
  }

  async queueFor({ method, args, before }) {
    switch (method) {
      case 'replacePage': {
        const page = args[0];
        this.queue.enqueue(`page:${page.id}`, 'upsert');
        if (descendantsChanged(before, page)) {
          await this.queueDescendants(page.id);
        }
        break;
      }
      case 'removePage':
        this.queue.enqueue(`page:${args[0]}`, 'delete');
        break;
      case 'replaceIndependentItem':
        this.queue.enqueue(`item:${args[0].item.id}`, 'upsert');
        break;
      case 'removeIndependentItem':
        this.queue.enqueue(`item:${args[0]}`, 'delete');
        break;
      case 'clear':
        this.queue.enqueue('all', 'upsert');
        break;
      default:
        break;
    }
  }

  /** Queues the documents of every page below a page, at any depth. */
  async queueDescendants(id) {
    const seen = new Set([id]);
    const open = [id];
    while (open.length) {
      for (const child of await this.repository.childrenOf(open.shift())) {
        if (seen.has(child.id)) {
          continue;
        }
        seen.add(child.id);
        this.queue.enqueue(`page:${child.id}`, 'upsert');
        open.push(child.id);
      }
    }
  }
}

export default SearchIndexer;
