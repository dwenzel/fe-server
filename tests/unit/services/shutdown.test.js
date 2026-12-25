/**
 * Stopping on SIGTERM/SIGINT: background work first, requests in flight finish within the grace
 * time, then the storage closes and the process exits 0; a second signal exits 1.
 */
import { describe, test, expect, jest } from '@jest/globals';
import { createShutdown } from '../../../src/services/shutdown.js';

const quietLogger = () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() });

/** A server whose close() completes when finish() is called, as with a request in flight. */
function fakeServer() {
  let done = null;
  return {
    close: jest.fn(callback => { done = callback; }),
    closeIdleConnections: jest.fn(),
    closeAllConnections: jest.fn(() => done?.()),
    finish: () => done?.()
  };
}

describe('Shutdown', () => {
  test('stops background work, waits for open requests, closes the storage and exits 0', async () => {
    const order = [];
    const server = fakeServer();
    const exit = jest.fn(code => order.push(`exit ${code}`));
    const shutdown = createShutdown({
      server,
      before: [() => order.push('watcher'), async () => order.push('search')],
      after: [() => order.push('storage')],
      logger: quietLogger(),
      exit
    });

    const stopping = shutdown('SIGTERM');
    await new Promise(resolve => setImmediate(resolve));
    expect(server.close).toHaveBeenCalled();
    expect(server.closeIdleConnections).toHaveBeenCalled();
    expect(order).toEqual(['watcher', 'search']);

    server.finish();
    await stopping;
    expect(order).toEqual(['watcher', 'search', 'storage', 'exit 0']);
    expect(server.closeAllConnections).not.toHaveBeenCalled();
  });

  test('closes connections still open after the grace time', async () => {
    const server = fakeServer();
    const exit = jest.fn();
    const logger = quietLogger();
    await createShutdown({ server, logger, grace: 20, exit })('SIGINT');
    expect(server.closeAllConnections).toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledWith(expect.stringMatching(/still open after 20 ms/));
    expect(exit).toHaveBeenCalledWith(0);
  });

  test('a failing step is logged and does not stop the shutdown', async () => {
    const server = fakeServer();
    const exit = jest.fn();
    const logger = quietLogger();
    const stopping = createShutdown({
      server,
      before: [() => { throw new Error('watcher gone'); }],
      after: [() => Promise.reject(new Error('storage busy'))],
      logger,
      exit
    })('SIGTERM');
    await new Promise(resolve => setImmediate(resolve));
    server.finish();
    await stopping;
    expect(logger.warn).toHaveBeenCalledWith('Shutdown: watcher gone');
    expect(logger.warn).toHaveBeenCalledWith('Shutdown: storage busy');
    expect(exit).toHaveBeenCalledWith(0);
  });

  test('a second signal exits at once with status 1', async () => {
    const server = fakeServer();
    const exit = jest.fn();
    const shutdown = createShutdown({ server, logger: quietLogger(), exit });
    const first = shutdown('SIGTERM');
    await shutdown('SIGTERM');
    expect(exit).toHaveBeenCalledWith(1);
    server.finish();
    await first;
    expect(exit).toHaveBeenLastCalledWith(0);
  });

  test('stops several servers together and waits for each', async () => {
    const order = [];
    const publicServer = fakeServer();
    const backendServer = fakeServer();
    const exit = jest.fn(code => order.push(`exit ${code}`));
    const stopping = createShutdown({
      servers: [publicServer, backendServer, null],
      after: [() => order.push('storage')],
      logger: quietLogger(),
      exit
    })('SIGTERM');
    await new Promise(resolve => setImmediate(resolve));
    expect(publicServer.close).toHaveBeenCalled();
    expect(backendServer.close).toHaveBeenCalled();
    expect(backendServer.closeIdleConnections).toHaveBeenCalled();

    publicServer.finish();
    await new Promise(resolve => setImmediate(resolve));
    expect(order).toEqual([]);
    backendServer.finish();
    await stopping;
    expect(order).toEqual(['storage', 'exit 0']);
  });
});

