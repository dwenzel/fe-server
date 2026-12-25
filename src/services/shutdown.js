/**
 * Stopping the server on SIGTERM and SIGINT: stop background work, stop accepting connections,
 * let requests in flight finish for a bounded time, close what is left and the storage, exit 0.
 * A second signal while stopping exits at once with status 1. Container runtimes wait 10 s
 * before they kill a process, so the grace time stays below that.
 */

export const SHUTDOWN_GRACE_MS = 8000;

/**
 * @param {Object} options
 * @param {import('http').Server} [options.server] - the HTTP server
 * @param {import('http').Server[]} [options.servers] - several HTTP servers, stopped together
 * @param {Array<() => (void|Promise<void>)>} [options.before] - background work to stop first
 *   (watchers, timers, workers); a failing step is logged and does not hold up the stop
 * @param {Array<() => (void|Promise<void>)>} [options.after] - run once no connection is left,
 *   such as closing the storage
 * @param {{ info: Function, warn: Function, error: Function }} options.logger
 * @param {number} [options.grace] - milliseconds requests in flight may take
 * @param {(code: number) => void} [options.exit] - process.exit, replaceable in tests
 * @returns {(signal: string) => Promise<void>} the signal handler
 */
export function createShutdown({ server, servers = [server], before = [], after = [], logger, grace = SHUTDOWN_GRACE_MS, exit = code => process.exit(code) }) {
  let stopping = false;
  const all = servers.filter(Boolean);

  const run = async (steps) => {
    for (const step of steps) {
      try {
        await step();
      } catch (error) {
        logger.warn(`Shutdown: ${error.message}`);
      }
    }
  };

  return async function shutdown(signal) {
    if (stopping) {
      logger.warn(`${signal} received again: exiting without waiting`);
      exit(1);
      return;
    }
    stopping = true;
    logger.info(`${signal} received: finishing requests in flight, then stopping`);
    await run(before);

    const closed = Promise.all(all.map(each => new Promise(resolve => each.close(() => resolve()))));
    // A keep-alive connection turns idle once its request is answered; close those as they come,
    // so the stop does not wait for the keep-alive timeout
    const closeIdle = () => all.forEach(each => each.closeIdleConnections?.());
    closeIdle();
    const idle = setInterval(closeIdle, 100);
    idle.unref?.();
    let timer;
    const late = new Promise(resolve => {
      timer = setTimeout(() => {
        logger.warn(`Shutdown: requests still open after ${grace} ms are closed`);
        all.forEach(each => each.closeAllConnections?.());
        resolve();
      }, grace);
      timer.unref?.();
    });
    await Promise.race([closed, late]);
    clearInterval(idle);
    clearTimeout(timer);

    await run(after);
    logger.info('Stopped');
    exit(0);
  };
}
