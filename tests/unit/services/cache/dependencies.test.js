/**
 * Unit tests for the request-scoped recording of dependencies
 */
import { describe, test, expect } from '@jest/globals';
import { recording, record, isRecording, withoutRecording, tagOf } from '../../../../src/services/cache/dependencies.js';

describe('Recording dependencies', () => {
  test('collects the tags added inside a recording, also after awaits', async () => {
    const { tags, result } = recording(async () => {
      record(tagOf.page('a'));
      await new Promise(resolve => setTimeout(resolve, 1));
      record(tagOf.items('news'), tagOf.page('a'));
      return 'done';
    });
    expect(await result).toBe('done');
    expect([...tags]).toEqual(['page:a', 'items:news']);
  });

  test('a tag added outside a recording goes nowhere', () => {
    expect(isRecording()).toBe(false);
    expect(() => record(tagOf.page('x'))).not.toThrow();
  });

  test('recordings of concurrent requests stay apart', async () => {
    const first = recording(async () => {
      await new Promise(resolve => setTimeout(resolve, 2));
      record('page:first');
    });
    const second = recording(async () => {
      record('page:second');
      await new Promise(resolve => setTimeout(resolve, 1));
    });
    await Promise.all([first.result, second.result]);
    expect([...first.tags]).toEqual(['page:first']);
    expect([...second.tags]).toEqual(['page:second']);
  });

  test('work run without recording adds nothing', async () => {
    const { tags, result } = recording(async () => {
      await withoutRecording(async () => record('page:hidden'));
      record('page:seen');
    });
    await result;
    expect([...tags]).toEqual(['page:seen']);
  });

  test('tag helpers', () => {
    expect(tagOf.shared('lang', 'en-GB')).toBe('shared:lang:en-GB');
    expect(tagOf.shared('footer', null)).toBe('shared:footer:');
    expect(tagOf.nav('p')).toBe('nav:p');
    expect(tagOf.navPage('p')).toBe('navpage:p');
  });
});
