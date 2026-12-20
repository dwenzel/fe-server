/**
 * Tests for the write lock
 */
import { describe, test, expect } from '@jest/globals';
import { WriteLock } from '../../../../src/services/storage/write-lock.js';

const pause = () => new Promise(resolve => setTimeout(resolve, 5));

describe('WriteLock', () => {
  test('runs work one after another, in the order it was queued', async () => {
    const lock = new WriteLock();
    const steps = [];
    const write = name => lock.run(async () => {
      steps.push(`${name} start`);
      await pause();
      steps.push(`${name} end`);
      return name;
    });

    expect(await Promise.all([write('a'), write('b'), write('c')])).toEqual(['a', 'b', 'c']);
    expect(steps).toEqual(['a start', 'a end', 'b start', 'b end', 'c start', 'c end']);
  });

  test('passes on a failure and goes on with the next work', async () => {
    const lock = new WriteLock();
    const failed = lock.run(async () => { throw new Error('broken'); });
    const next = lock.run(() => 'next');

    await expect(failed).rejects.toThrow('broken');
    expect(await next).toBe('next');
  });
});
