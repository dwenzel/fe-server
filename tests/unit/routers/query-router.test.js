/**
 * Unit tests: selections built from the parameters of the public query
 */
import { describe, test, expect } from '@jest/globals';
import { selectionFromQuery } from '../../../src/routers/queryRouter.js';

describe('selectionFromQuery', () => {
  test('a single type stays a string', () => {
    expect(selectionFromQuery('pages', { type: 'article' }).selection.type).toBe('article');
  });

  test('types separated by commas become a list, trimmed and without repeats', () => {
    expect(selectionFromQuery('pages', { type: 'article, event,article' }).selection.type).toEqual(['article', 'event']);
    expect(selectionFromQuery('items', { type: 'news,' }).selection.type).toBe('news');
  });
});

describe('locale parameter', () => {
  test('is accepted for pages and refused for items', () => {
    expect(selectionFromQuery('pages', { type: 'article', locale: 'de-DE' }).violations).toEqual([]);
    expect(selectionFromQuery('items', { type: 'news', locale: 'de-DE' }).violations).toEqual([{ location: 'locale', message: 'unknown parameter "locale"' }]);
  });
});
