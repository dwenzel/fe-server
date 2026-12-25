/**
 * Counts failed authentications per client address in a fixed window. An address that reaches
 * the limit within the window is blocked for one window length after its last counted failure.
 * Kept in memory: each server instance counts on its own, and a restart forgets the counts.
 */

export const MAX_ADDRESSES = 10000;

/**
 * @param {Object} options
 * @param {number} options.limit - failures within the window that block; 0 turns the limit off
 * @param {number} options.window - seconds of the window and of the block
 * @param {() => number} [options.now] - clock in milliseconds
 * @param {number} [options.maxAddresses] - addresses kept at most; the oldest are dropped first
 * @param {(address: string, seconds: number) => void} [options.onBlock] - called once per block
 */
export function createAuthFailureLimiter({ limit, window, now = Date.now, maxAddresses = MAX_ADDRESSES, onBlock = () => {} }) {
  const windowMs = window * 1000;
  const entries = new Map();
  let lastSweep = now();

  const expired = (entry, time) => entry.blockedUntil <= time && entry.windowStart + windowMs <= time;

  function sweep(time) {
    if (time - lastSweep < windowMs) {
      return;
    }
    lastSweep = time;
    for (const [address, entry] of entries) {
      if (expired(entry, time)) {
        entries.delete(address);
      }
    }
  }

  return {
    enabled: limit > 0,

    /**
     * Seconds the address is still blocked, or 0.
     * @param {string} address
     * @returns {number}
     */
    blockedFor(address) {
      if (limit === 0) {
        return 0;
      }
      const time = now();
      sweep(time);
      const entry = entries.get(address);
      if (!entry || entry.blockedUntil <= time) {
        return 0;
      }
      return Math.ceil((entry.blockedUntil - time) / 1000);
    },

    /**
     * Counts a failed authentication of the address.
     * @param {string} address
     */
    fail(address) {
      if (limit === 0) {
        return;
      }
      const time = now();
      let entry = entries.get(address);
      if (entry && expired(entry, time)) {
        entries.delete(address);
        entry = undefined;
      }
      if (!entry) {
        if (entries.size >= maxAddresses) {
          entries.delete(entries.keys().next().value);
        }
        entry = { failures: 0, windowStart: time, blockedUntil: 0 };
        entries.set(address, entry);
      } else if (entry.windowStart + windowMs <= time) {
        entry.failures = 0;
        entry.windowStart = time;
      }
      entry.failures += 1;
      if (entry.failures >= limit && entry.blockedUntil <= time) {
        entry.blockedUntil = time + windowMs;
        onBlock(address, window);
      }
    },

    /** Number of addresses kept */
    get size() {
      return entries.size;
    }
  };
}
