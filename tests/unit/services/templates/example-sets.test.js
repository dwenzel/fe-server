/**
 * The example sets in Pug and Mustache: they validate and render with the engines installed for
 * development, and a set is not prepared when its engine is not installed.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, test, expect, jest } from '@jest/globals';
import { prepareTemplateSet } from '../../../../src/services/templates/template-set.js';
import { EngineRegistry } from '../../../../src/services/templates/engines.js';
import TemplateRenderer from '../../../../src/services/templates/template-renderer.js';

/** The renderer configuration the server builds for a set (config/templates.js, which uses import.meta). */
const configFor = (location, language) => ({
  defaultEngine: language,
  enabledEngines: [language],
  templatePaths: { [language]: path.join(location, 'templates', language) },
  engineOptions: { pug: { cache: true }, mustache: { cache: true } },
  defaultTemplates: { page: { default: 'pages/page' }, item: { default: 'items/item' }, error: { default: 'errors/error' } },
  listTemplates: { page: 'pages/page-list', item: 'items/item-list' }
});

const logger = () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() });

const page = {
  id: '00000000-0000-4000-8000-000000000001',
  isRoot: true,
  name: 'Home',
  metadata: { title: 'Welcome', description: 'The start page' },
  slots: { main: [{ id: '00000000-0000-4000-8000-000000000002', type: 'text', name: 'Intro', data: { text: 'Hello from the slot' } }] }
};

describe.each([
  ['pug', 'examples/pug-set', 'Rendered with Pug'],
  ['mustache', 'examples/mustache-set', 'Rendered with Mustache']
])('The %s example set', (language, location, footer) => {
  test('is valid', () => {
    const prepared = prepareTemplateSet({ location });

    expect(prepared.problems).toEqual([]);
    expect(prepared.set.manifest.language).toBe(language);
  });

  test('renders a page with the items of its slots, and a neutral error template', () => {
    const log = logger();
    const renderer = new TemplateRenderer(configFor(path.resolve(location), language), log);

    const html = renderer.renderPage(page);
    expect(html).toContain('<title>Welcome</title>');
    expect(html).toContain('<h1>Welcome</h1>');
    expect(html).toContain('The start page');
    expect(html).toContain('<h2>Intro</h2>');
    expect(html).toContain('<dt>text</dt><dd>Hello from the slot</dd>');
    expect(html).toContain(footer);

    // The generic error template: the fallback of generic rendering, neutral in every example set
    const error = renderer.engines[language].render('errors/error', { statusCode: 404, message: 'Page not found' }, { layout: false });
    expect(error).toContain('404');
    expect(error).toContain('Page not found');
    expect(error).not.toContain('/api/v1');
    expect(error).not.toContain('Frontend Server');
    expect(log.error).not.toHaveBeenCalled();
  });
});

describe('An example set whose engine is not installed', () => {
  test('is not prepared, and the problem names the package', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'example-sets-'));
    try {
      const prepared = prepareTemplateSet({ location: 'examples/mustache-set', engines: new EngineRegistry({ from: [path.join(root, 'server.js')] }) });

      expect(prepared.set).toBeNull();
      expect(prepared.problems).toEqual(['language mustache needs the package "mustache", which is not installed']);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
