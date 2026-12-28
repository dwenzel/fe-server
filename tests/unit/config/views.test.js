/**
 * Unit tests: settings of views (VIEW_MAX_ITEMS)
 */
import { describe, test, expect } from '@jest/globals';
import { viewsFrom, ViewsConfigurationError, VIEW_DEFAULTS } from '../../../src/config/views.js';

describe('viewsFrom', () => {
  test('defaults to 2000 entries', () => {
    expect(viewsFrom({})).toEqual({ maxItems: 2000 });
    expect(viewsFrom({ VIEW_MAX_ITEMS: ' ' })).toEqual(VIEW_DEFAULTS);
  });

  test('takes a positive whole number', () => {
    expect(viewsFrom({ VIEW_MAX_ITEMS: ' 500 ' })).toEqual({ maxItems: 500 });
  });

  test.each(['0', '-1', '1.5', 'many'])('refuses %s, naming the setting', (value) => {
    expect(() => viewsFrom({ VIEW_MAX_ITEMS: value })).toThrow(ViewsConfigurationError);
    expect(() => viewsFrom({ VIEW_MAX_ITEMS: value })).toThrow(/^VIEW_MAX_ITEMS: /);
  });
});
