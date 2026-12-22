/**
 * The content writes of a repository: every method that can change delivered content.
 */
export const WRITE_METHODS = ['replacePage', 'removePage', 'replaceIndependentItem', 'removeIndependentItem', 'putShared', 'removeShared', 'clear'];

/**
 * A repository that calls onChange after each successful content write, so that caches of
 * delivered content can be cleared in one place for every writer (API, batches, publishing).
 * Reads and other methods are passed through unchanged.
 * @param {Object} repository
 * @param {function(): (void|Promise<void>)} onChange - awaited before the write returns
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
        const result = await value.apply(target, args);
        await onChange();
        return result;
      };
    }
  });
}
