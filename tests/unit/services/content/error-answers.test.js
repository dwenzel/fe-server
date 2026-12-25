import { describe, test, expect, beforeEach, jest } from '@jest/globals';
import { builtInErrorPage, ErrorAnswers, ERRORS_DOCUMENT } from '../../../../src/services/content/error-answers.js';
import { MemoryRepository } from '../../../../src/services/storage/memory-repository.js';

describe('builtInErrorPage', () => {
  test('is a complete document with the status and the message', () => {
    const html = builtInErrorPage(404, 'Page not found');

    expect(html).toMatch(/^<!DOCTYPE html>/);
    expect(html).toContain('<title>404 Page not found</title>');
    expect(html).toContain('<h1>404</h1>');
    expect(html).toContain('<p>Page not found</p>');
  });

  test('carries no server name, no links into the API and no stack', () => {
    for (const html of [builtInErrorPage(404, 'Page not found'), builtInErrorPage(500, 'The page could not be displayed')]) {
      expect(html).not.toContain('Frontend Server');
      expect(html).not.toContain('/api/v1');
      expect(html).not.toContain('<a ');
      expect(html).not.toMatch(/at .+\(.+:\d+:\d+\)/);
    }
  });

  test('escapes the message', () => {
    expect(builtInErrorPage(404, '<script>x</script>')).toContain('&lt;script&gt;x&lt;/script&gt;');
  });
});

describe('ErrorAnswers', () => {
  const ROOT = { id: 'root', isRoot: true, slug: '' };
  const EN = { id: 'en', parent: 'root', slug: 'en', locale: 'en-US' };
  const NOT_FOUND = { id: 'not-found', parent: 'root', slug: 'not-found', name: 'Not found' };
  const NOT_FOUND_EN = { id: 'not-found-en', parent: 'en', slug: 'not-found', name: 'Not found (en)' };
  let repository;
  let logger;
  let documents;
  let rendered;

  const answers = (overrides = {}) => new ErrorAnswers({
    repository,
    deliverPage: async id => (await repository.getPage(id)),
    renderPage: async page => { rendered.push(page.id); return `<page ${page.id}>`; },
    documents,
    sharedFor: async page => ({ context: page ? page.id : null }),
    effectiveLocale: async id => (id === 'en' || id === 'not-found-en' ? 'en-US' : 'de-DE'),
    logger,
    ...overrides
  });

  beforeEach(async () => {
    repository = new MemoryRepository();
    for (const page of [ROOT, EN, NOT_FOUND, NOT_FOUND_EN]) {
      await repository.replacePage(page, null);
    }
    logger = { warn: jest.fn(), error: jest.fn() };
    documents = null;
    rendered = [];
  });

  test('shows the page the source names for the status, for the locale of the context', async () => {
    await repository.putShared(ERRORS_DOCUMENT, null, { 404: 'not-found' });
    await repository.putShared(ERRORS_DOCUMENT, 'en-US', { 404: 'not-found-en' });

    expect(await answers().html(404, { context: ROOT })).toBe('<page not-found>');
    expect(await answers().html(404, { context: EN })).toBe('<page not-found-en>');
  });

  test('takes the document of the locale as a whole; without one, the document without locale', async () => {
    await repository.putShared(ERRORS_DOCUMENT, null, { 404: 'not-found', 500: 'not-found' });
    await repository.putShared(ERRORS_DOCUMENT, 'en-US', { 404: 'not-found-en' });

    expect(await answers().html(500, { context: EN })).toMatch(/<h1>500<\/h1>/);
    expect(await answers().html(500, { context: ROOT })).toBe('<page not-found>');
  });

  test('ignores malformed entries and documents', async () => {
    await repository.putShared(ERRORS_DOCUMENT, null, { 404: 42, 500: '', abc: 'not-found' });
    expect(await answers().html(404, { context: ROOT, message: 'Page not found' })).toContain('<p>Page not found</p>');
    expect(await answers().html(500, { context: ROOT })).toContain('<h1>500</h1>');

    await repository.putShared(ERRORS_DOCUMENT, null, ['not-found']);
    expect(await answers().html(404, { context: ROOT })).toContain('<h1>404</h1>');
    expect(rendered).toEqual([]);
  });

  test('goes on with the next step when the named page is not stored', async () => {
    await repository.putShared(ERRORS_DOCUMENT, null, { 404: 'missing' });

    expect(await answers().html(404, { context: ROOT })).toContain('<h1>404</h1>');
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining('the page missing named in "errors" is not stored'));
  });

  test('goes on with the next step when the named page fails to render', async () => {
    await repository.putShared(ERRORS_DOCUMENT, null, { 404: 'not-found' });
    documents = { hasErrorTemplate: () => true, error: (status, options) => `<set ${status} ${options.locale} ${options.shared.context}>` };

    const html = await answers({ renderPage: async () => { throw new Error('broken'); } }).html(404, { context: EN });

    expect(html).toBe('<set 404 en-US en>');
    expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('failed: broken'), expect.any(Error));
  });

  test('without a named page, renders the error template of the set with the shared data of the context', async () => {
    documents = { hasErrorTemplate: status => status === 404, error: (status, options) => `<set ${status} ${options.locale} ${options.shared.context}>` };

    expect(await answers().html(404, { context: ROOT })).toBe('<set 404 de-DE root>');
    expect(await answers().html(404)).toBe('<set 404 undefined null>');
    expect(await answers().html(500, { context: ROOT })).toContain('<h1>500</h1>');
  });

  test('falls back to the built-in page when the set template fails', async () => {
    documents = { hasErrorTemplate: () => true, error: () => { throw new Error('template broken'); } };

    expect(await answers().html(500, { context: ROOT, message: 'The page could not be displayed' }))
      .toContain('<p>The page could not be displayed</p>');
    expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('template broken'), expect.any(Error));
  });

  test('falls back to the built-in page when the shared data cannot be read', async () => {
    await repository.putShared(ERRORS_DOCUMENT, null, { 404: 'not-found' });
    repository.getShared = async () => { throw new Error('database gone'); };

    expect(await answers().html(404, { context: ROOT })).toContain('<h1>404</h1>');
    expect(logger.error).toHaveBeenCalled();
  });
});
