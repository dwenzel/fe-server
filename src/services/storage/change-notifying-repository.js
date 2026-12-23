/**
 * The content writes of a repository: every method that can change delivered content.
 */
export const WRITE_METHODS = ['replacePage', 'removePage', 'replaceIndependentItem', 'removeIndependentItem', 'putShared', 'removeShared', 'clear'];

/** Writes for which the change carries the page as stored before the write. */
const PAGE_WRITES = { replacePage: args => args[0] && args[0].id, removePage: args => args[0] };

/**
 * A repository that calls onChange after each successful content write, so that caches of
 * delivered content and the search index can follow every writer (API, batches, publishing) in
 * one place. Reads and other methods are passed through unchanged.
 *
 * The change names the write method and its arguments; for writes of pages it carries the page as
 * stored before the write under `before` (null for a new page), read just before the write.
 *
 * @param {Object} repository
 * @param {function({ method: string, args: Array<*>, before?: Object|null }): (void|Promise<void>)} onChange
 *   awaited before the write returns
 * @returns {Object} the repository, observed
 */
export function notifyingChanges(repository, onChange) {
  return new Proxy(repository, {
    get(target, property, receiver) {
      const value = Reflect.get(target, property, receiver);
      if (!WRITE_METHODS.includes(property) || typeof value !== 'function') {
        return typeof value === 'function' ? value.bind(target) : value;
      }
      return async (...args) => {
        const change = { method: property, args };
        if (Object.hasOwn(PAGE_WRITES, property) && typeof target.getPage === 'function') {
          const id = PAGE_WRITES[property](args);
          change.before = id === undefined || id === null ? null : await target.getPage(id);
        }
        const result = await value.apply(target, args);
        await onChange(change);
        return result;
      };
    }
  });
}
