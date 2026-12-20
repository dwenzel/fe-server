/**
 * Runs writes one after another. A write validates against the stored state and then changes it;
 * with the lock, no other write can change that state in between.
 */
export class WriteLock {
  constructor() {
    this.tail = Promise.resolve();
  }

  /**
   * Runs the work after all work queued before it has finished, whether it succeeded or failed.
   * @param {() => Promise<*>|*} work
   * @returns {Promise<*>} the result of the work
   */
  run(work) {
    const result = this.tail.then(() => work());
    this.tail = result.catch(() => {});
    return result;
  }
}

export default WriteLock;
