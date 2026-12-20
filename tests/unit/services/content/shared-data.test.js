/**
 * Unit tests for shared data: the documents a render receives for a locale
 */
import { describe, test, expect, beforeEach } from '@jest/globals';
import { SharedData } from '../../../../src/services/content/shared-data.js';
import { MemoryRepository } from '../../../../src/services/storage/memory-repository.js';
import { LocalePolicy } from '../../../../src/services/content/locales.js';

describe('SharedData', () => {
  let repository;
  let shared;

  beforeEach(async () => {
    repository = new MemoryRepository();
    shared = new SharedData(repository, ['labels', 'footer', 'notice'], new LocalePolicy(['de-DE', 'en-US']));
    await repository.putShared('labels', null, { more: 'more' });
    await repository.putShared('labels', 'de-DE', { more: 'mehr' });
    await repository.putShared('footer', 'de-DE', { text: 'Fußzeile' });
    await repository.putShared('undeclared', null, { x: 1 });
  });

  test('a page receives the document of its locale for every name of the set', async () => {
    expect(await shared.forLocale('de-DE')).toEqual({ labels: { more: 'mehr' }, footer: { text: 'Fußzeile' }, notice: {} });
  });

  test('without a document for its locale, a page receives the one without locale, else an empty object', async () => {
    expect(await shared.forLocale('en-US')).toEqual({ labels: { more: 'more' }, footer: {}, notice: {} });
  });

  test('without a locale, the documents without locale', async () => {
    expect(await shared.forLocale(undefined)).toEqual({ labels: { more: 'more' }, footer: {}, notice: {} });
    expect(await shared.forLocale(null)).toEqual({ labels: { more: 'more' }, footer: {}, notice: {} });
  });

  test('a set without shared names receives nothing', async () => {
    expect(await new SharedData(repository).forLocale('de-DE')).toEqual({});
  });

  test('checks the locale of a request against the site', () => {
    expect(shared.checkLocale(undefined)).toEqual({ locale: null });
    expect(shared.checkLocale('de-de')).toEqual({ locale: 'de-DE' });
    expect(shared.checkLocale('fr-FR').message).toBe('locale "fr-FR" is not one of the locales of this site: de-DE, en-US');
  });
});
