/**
 * The limiter counts failed authentications per address in a fixed window and blocks an address
 * for one window length once it reaches the limit.
 */
import { describe, test, expect, jest } from '@jest/globals';
import { createAuthFailureLimiter } from '../../../src/middleware/authFailureLimiter.js';

const clock = () => {
  let time = 1_000_000;
  return { now: () => time, advance: seconds => { time += seconds * 1000; } };
};

const limiterWith = (options = {}) => {
  const time = clock();
  const onBlock = jest.fn();
  const limiter = createAuthFailureLimiter({ limit: 3, window: 60, now: time.now, onBlock, ...options });
  return { limiter, time, onBlock };
};

describe('Auth failure limiter', () => {
  test('an address is not blocked below the limit', () => {
    const { limiter } = limiterWith();
    limiter.fail('203.0.113.7');
    limiter.fail('203.0.113.7');
    expect(limiter.blockedFor('203.0.113.7')).toBe(0);
  });

  test('at the limit the address is blocked for one window, and the block is reported once', () => {
    const { limiter, time, onBlock } = limiterWith();
    for (let i = 0; i < 3; i++) {
      limiter.fail('203.0.113.7');
    }
    expect(limiter.blockedFor('203.0.113.7')).toBe(60);
    limiter.fail('203.0.113.7');
    expect(onBlock).toHaveBeenCalledTimes(1);
    expect(onBlock).toHaveBeenCalledWith('203.0.113.7', 60);
    time.advance(59.5);
    expect(limiter.blockedFor('203.0.113.7')).toBe(1);
  });

  test('the block ends after the window', () => {
    const { limiter, time } = limiterWith();
    for (let i = 0; i < 3; i++) {
      limiter.fail('203.0.113.7');
    }
    time.advance(60);
    expect(limiter.blockedFor('203.0.113.7')).toBe(0);
  });

  test('failures of an earlier window do not count', () => {
    const { limiter, time } = limiterWith();
    limiter.fail('203.0.113.7');
    limiter.fail('203.0.113.7');
    time.advance(61);
    limiter.fail('203.0.113.7');
    expect(limiter.blockedFor('203.0.113.7')).toBe(0);
  });

  test('other addresses are not affected', () => {
    const { limiter } = limiterWith();
    for (let i = 0; i < 3; i++) {
      limiter.fail('203.0.113.7');
    }
    expect(limiter.blockedFor('198.51.100.1')).toBe(0);
  });

  test('a limit of 0 counts and blocks nothing', () => {
    const { limiter } = limiterWith({ limit: 0 });
    for (let i = 0; i < 100; i++) {
      limiter.fail('203.0.113.7');
    }
    expect(limiter.enabled).toBe(false);
    expect(limiter.blockedFor('203.0.113.7')).toBe(0);
    expect(limiter.size).toBe(0);
  });

  test('expired addresses are removed', () => {
    const { limiter, time } = limiterWith();
    limiter.fail('203.0.113.7');
    limiter.fail('198.51.100.1');
    time.advance(120);
    limiter.blockedFor('192.0.2.1');
    expect(limiter.size).toBe(0);
  });

  test('at most the given number of addresses is kept, the oldest are dropped first', () => {
    const { limiter } = limiterWith({ maxAddresses: 2 });
    limiter.fail('192.0.2.1');
    limiter.fail('192.0.2.2');
    limiter.fail('192.0.2.3');
    expect(limiter.size).toBe(2);
    limiter.fail('192.0.2.1');
    limiter.fail('192.0.2.1');
    expect(limiter.blockedFor('192.0.2.1')).toBe(0);
  });
});
