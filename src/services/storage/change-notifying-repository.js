/**
 * The content writes of a repository: every method that can change delivered content.
 */
export const WRITE_METHODS = ['replacePage', 'removePage', 'replaceIndependentItem', 'removeIndependentItem', 'putShared', 'removeShared', 'clear'];

/** Writes for which the change carries the page or item as stored before the write: the read and the id. */
const WRITES_WITH_BEFORE = {
  replacePage: { read: 'getPage', id: args => args[0] && args[0].id },
  removePage: { read: 'getPage', id: args => args[0] },
  replaceIndependentItem: { read: 'getItem', id: args => args[0] && args[0].item && args[0].item.id },
  removeIndependentItem: { read: 'getItem', id: args => args[0] }
};

/**
 * A repository that calls onChange after each successful content write, so that caches of
 * delivered content and the search index can follow every writer (API, batches, publishing) in
 * one place. Reads and other methods are passed through unchanged.
 *
 * The change names the write method and its arguments; for writes of pages and independent items
 * it carries the page or item as stored before the write under `before` (null for a new one), read
 * just before the write.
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
        const withBefore = Object.hasOwn(WRITES_WITH_BEFORE, property) ? WRITES_WITH_BEFORE[property] : null;
        if (withBefore && typeof target[withBefore.read] === 'function') {
          const id = withBefore.id(args);
          change.before = id === undefined || id === null ? null : await target[withBefore.read](id);
        }
        const result = await value.apply(target, args);
        await onChange(change);
        return result;
      };
    }
  });
}
