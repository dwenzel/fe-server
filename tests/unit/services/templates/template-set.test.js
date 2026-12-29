/**
 * Tests for loading template sets
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, test, expect, beforeEach, afterEach, jest } from '@jest/globals';
import { EngineRegistry } from '../../../../src/services/templates/engines.js';
import { loadTemplateSet, checkManifest, checkErrors, MANIFEST_FILE, indexTemplates, handleOfFile, handleOfReference, validateTemplateSet, prepareTemplateSet, selectStartSet } from '../../../../src/services/templates/template-set.js';

const manifest = {
  name: 'example',
  version: '1.2.0',
  language: 'handlebars',
  publicPath: '/assets',
  styles: ['css/main.css'],
  scripts: ['js/main.js'],
  shell: '@shell',
  shared: ['labels']
};

/** Writes files given as { relative path: content } below a directory. */
function writeTree(directory, files) {
  for (const [relative, content] of Object.entries(files)) {
    const file = path.join(directory, relative);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content));
  }
}

describe('Template sets', () => {
  let root;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'template-set-'));
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  test('loads a complete set with templates at any depth and its static files', () => {
    const location = path.join(root, 'set');
    writeTree(location, {
      [MANIFEST_FILE]: manifest,
      'types/page-default.json': { name: 'default', kind: 'page' },
      'templates/shell.hbs': '<html>{{{body}}}</html>',
      'templates/components/text/text.hbs': '<p>{{text}}</p>',
      'static/css/main.css': 'body {}'
    });

    const { set, problems } = loadTemplateSet({ location });

    expect(problems).toEqual([]);
    expect(set.manifest).toEqual(manifest);
    expect(set.typesDirectory).toBe(path.join(location, 'types'));
    expect(set.templates.map(template => template.relative)).toEqual([
      path.join('templates', 'components', 'text', 'text.hbs'),
      path.join('templates', 'shell.hbs')
    ]);
    expect(set.staticDirectories).toEqual([path.join(location, 'static')]);
  });

  test('assembles a set from a description and a bundle', () => {
    const location = path.join(root, 'description');
    const bundle = path.join(root, 'bundle');
    writeTree(location, { [MANIFEST_FILE]: manifest, 'types/page-default.json': {}, 'templates/shell.hbs': '' });
    writeTree(bundle, { 'templates/pages/home.hbs': '', 'static/js/main.js': '' });

    const { set, problems } = loadTemplateSet({ location, bundle });

    expect(problems).toEqual([]);
    expect(set.templates.map(template => template.file)).toEqual([
      path.join(location, 'templates', 'shell.hbs'),
      path.join(bundle, 'templates', 'pages', 'home.hbs')
    ]);
    expect(set.staticDirectories).toEqual([path.join(bundle, 'static')]);
    expect(set.bundle).toBe(bundle);
  });

  test('takes only files of the set\'s language as templates; program files are not loaded', () => {
    const location = path.join(root, 'set');
    writeTree(location, {
      [MANIFEST_FILE]: manifest,
      'types/page-default.json': {},
      'templates/text/text.hbs': '',
      'templates/text/text.config.js': 'module.exports = {}',
      'templates/text/text.pug': 'p text'
    });

    expect(loadTemplateSet({ location }).set.templates.map(template => path.basename(template.file))).toEqual(['text.hbs']);
  });

  test.each(Object.keys(manifest))('reports a missing manifest entry: %s', (entry) => {
    const incomplete = { ...manifest };
    delete incomplete[entry];

    expect(checkManifest(incomplete)).toEqual([`manifest entry "${entry}" is missing`]);
  });

  test('reports every missing or invalid entry together and does not load the set', () => {
    const location = path.join(root, 'set');
    writeTree(location, {
      [MANIFEST_FILE]: { language: 'twig', publicPath: '/', styles: 'main.css', scripts: [], shell: 'shell', shared: [] },
      'types/page-default.json': {}
    });

    const { set, problems } = loadTemplateSet({ location });

    expect(set).toBeNull();
    expect(problems).toEqual([
      'manifest entry "name" is missing',
      'manifest entry "version" is missing',
      'manifest entry "language" must be one of: handlebars, pug, mustache',
      'manifest entry "publicPath" must be a URL path below the root, such as /assets',
      'manifest entry "styles" must be a list of paths',
      'manifest entry "shell" must be the handle of a template, such as @shell'
    ]);
  });

  test('reports a missing location, manifest, types directory and bundle', () => {
    expect(loadTemplateSet({ location: path.join(root, 'none') }).problems).toEqual([`the set location ${path.join(root, 'none')} is not a directory`]);

    const location = path.join(root, 'empty');
    fs.mkdirSync(location);
    expect(loadTemplateSet({ location, bundle: path.join(root, 'nobundle') }).problems).toEqual([
      `the bundle location ${path.join(root, 'nobundle')} is not a directory`,
      'the set has no manifest (template-set.json, template-set.yaml or template-set.yml)',
      'the set has no directory types/'
    ]);
  });

  test('reports a manifest that is not valid JSON or not an object', () => {
    const location = path.join(root, 'set');
    writeTree(location, { [MANIFEST_FILE]: '{ "name": ', 'types/x.json': {} });
    expect(loadTemplateSet({ location }).problems[0]).toMatch(/^the manifest template-set.json cannot be read: /);

    expect(checkManifest(['name'])).toEqual(['the manifest must be an object']);
  });

  test('reads a manifest in YAML as it reads the same manifest in JSON', () => {
    const yamlSet = path.join(root, 'yaml-set');
    const yamlManifest = Object.entries(manifest).map(([key, value]) => `${key}: ${JSON.stringify(value)}`).join('\n');
    writeTree(yamlSet, { 'template-set.yaml': yamlManifest, 'types/page-default.yml': 'name: default\nkind: page\n', 'templates/shell.hbs': '' });
    const jsonSet = path.join(root, 'json-set');
    writeTree(jsonSet, { [MANIFEST_FILE]: manifest, 'types/page-default.json': { name: 'default', kind: 'page' }, 'templates/shell.hbs': '' });

    const fromYaml = loadTemplateSet({ location: yamlSet });
    const fromJson = loadTemplateSet({ location: jsonSet });

    expect(fromYaml.problems).toEqual(fromJson.problems);
    expect(fromYaml.set.manifest).toEqual(fromJson.set.manifest);
  });

  test('reports two manifests and names both files', () => {
    const location = path.join(root, 'set');
    writeTree(location, { [MANIFEST_FILE]: manifest, 'template-set.yml': 'name: example\n', 'types/x.json': {} });

    expect(loadTemplateSet({ location }).problems).toContain('the set has more than one manifest: template-set.json, template-set.yml; keep one');
  });

  test('reports a YAML manifest with a syntax error by file, line and column', () => {
    const location = path.join(root, 'set');
    writeTree(location, { 'template-set.yaml': 'name: example\nversion: [1\n', 'types/x.json': {} });

    expect(loadTemplateSet({ location }).problems[0]).toMatch(/^the manifest template-set\.yaml cannot be read: .*\(line \d+, column \d+\)$/);
  });

  test('reports problems of views with the manifest, with the limit of VIEW_MAX_ITEMS', () => {
    const views = { news: { selection: { pick: 'items', type: 'text', limit: 2500 }, answer: { shared: { l: 'labels.x', m: 'missing' } } } };
    expect(checkManifest({ ...manifest, views })).toEqual([
      'view news: limit 2500 is above the maximum of 2000 entries (VIEW_MAX_ITEMS)',
      'view news: answer: shared m reads "missing", which is not shared data of the set'
    ]);
    process.env.VIEW_MAX_ITEMS = '3000';
    try {
      expect(checkManifest({ ...manifest, views })).toHaveLength(1);
    } finally {
      delete process.env.VIEW_MAX_ITEMS;
    }
  });

  test('reports problems of the search section with the manifest', () => {
    expect(checkManifest({ ...manifest, search: { items: { text: { fields: { headline: 'heading' } } } } })).toEqual([
      'manifest entry "search": item type text: field headline fills the unknown index field "heading"; known are title, text, summary, date, image'
    ]);
    expect(checkManifest({ ...manifest, search: { items: { text: { fields: { headline: 'title' } } } } })).toEqual([]);
    expect(checkManifest({ ...manifest, shared: ['search'], search: { items: { text: { fields: { headline: 'title' } } } } })).toEqual([
      '"search" names shared data or a menu, but holds the search data of results pages'
    ]);
  });

  test('accepts error templates by status and default, and reports every problem of the errors section', () => {
    expect(checkManifest({ ...manifest, errors: { 404: { template: '@not-found' }, default: { template: '@error--plain' } } })).toEqual([]);
    expect(checkManifest({ ...manifest, errors: { 302: { template: '@x' }, 404: '@x', 500: { template: 'x' } } })).toEqual([
      'manifest entry "errors" has the key "302"; keys are statuses from 400 to 599 or default',
      'manifest entry "errors": 404 must be an object with the handle of a template, such as { "template": "@not-found" }',
      'manifest entry "errors": 500 must be an object with the handle of a template, such as { "template": "@not-found" }'
    ]);
    expect(checkManifest({ ...manifest, errors: [] })).toEqual(['manifest entry "errors" must be an object']);
    expect(checkErrors({ 600: { template: '@x' }, abc: { template: '@x' } }, 'handlebars')).toHaveLength(2);
  });

  test('reports problems of record pages with the manifest, and reserves the name record', () => {
    const records = { 'job-detail': { endpoint: 'jobs', key: 'id' } };
    expect(checkManifest({ ...manifest, records })).toEqual([]);
    expect(checkManifest({ ...manifest, records: { 'job-detail': { endpoint: 'jobs' } } })).toEqual([
      'manifest entry "records": page type job-detail lacks key'
    ]);
    expect(checkManifest({ ...manifest, shared: ['record'], records })).toEqual([
      '"record" names shared data or a menu, but holds the record of record pages'
    ]);
    // Without record pages the name is free
    expect(checkManifest({ ...manifest, shared: ['record'] })).toEqual([]);
  });

  describe('content security policy', () => {
    test('accepts directives with lists of sources', () => {
      expect(checkManifest({ ...manifest, contentSecurityPolicy: {
        'default-src': ['\'self\''],
        'script-src': ['\'self\'', 'https://cdn.example.org'],
        'frame-src': ['https://video.example.org'],
        'upgrade-insecure-requests': []
      } })).toEqual([]);
    });

    test('names an unknown directive', () => {
      expect(checkManifest({ ...manifest, contentSecurityPolicy: { 'scripts-src': ['\'self\''] } }))
        .toEqual(['manifest entry "contentSecurityPolicy" has the unknown directive "scripts-src"']);
    });

    test('names a directive whose source would end the directive or the header', () => {
      for (const source of ['\'self\'; script-src *', 'a.example.org, b.example.org', '\'self\'\nscript-src *']) {
        expect(checkManifest({ ...manifest, contentSecurityPolicy: { 'img-src': [source] } }))
          .toEqual(['manifest entry "contentSecurityPolicy": a source of img-src contains a semicolon, comma or line break']);
      }
    });

    test('names a directive without a list of non-empty texts', () => {
      for (const sources of ['\'self\'', [], [''], [1], null]) {
        expect(checkManifest({ ...manifest, contentSecurityPolicy: { 'img-src': sources } }))
          .toEqual(['manifest entry "contentSecurityPolicy": img-src must be a list of sources (non-empty texts)']);
      }
    });

    test('refuses reporting directives and a policy that is not an object', () => {
      expect(checkManifest({ ...manifest, contentSecurityPolicy: { 'report-uri': ['https://r.example.org'], 'report-to': ['csp'] } })).toEqual([
        'manifest entry "contentSecurityPolicy": report-uri is set by the operator (CSP_REPORT_URI), not by the set',
        'manifest entry "contentSecurityPolicy": report-to is set by the operator (CSP_REPORT_URI), not by the set'
      ]);
      expect(checkManifest({ ...manifest, contentSecurityPolicy: ['default-src'] }))
        .toEqual(['manifest entry "contentSecurityPolicy" must be an object of directives and lists of sources']);
    });
  });

  test('rejects error templates in a set without a shell', () => {
    expect(checkManifest({ ...manifest, language: 'pug', errors: { default: { template: '@error' } } })).toEqual([
      'manifest entry "errors" needs a set with a shell; a set in pug has none'
    ]);
  });

  describe('handles', () => {
    test('a template is addressed by @ and its file name, wherever it is located', () => {
      const location = path.join(root, 'set');
      writeTree(location, {
        [MANIFEST_FILE]: manifest,
        'types/x.json': {},
        'templates/shell.hbs': '',
        'templates/components/molecules/teaser/teaser.hbs': '',
        'templates/pages/home.page.hbs': ''
      });

      const { handles, problems } = indexTemplates(loadTemplateSet({ location }).set.templates);

      expect(problems).toEqual([]);
      expect([...handles.keys()].sort()).toEqual(['@home.page', '@shell', '@teaser']);
      expect(handles.get('@teaser').relative).toBe(path.join('templates', 'components', 'molecules', 'teaser', 'teaser.hbs'));
    });

    test('rejects a duplicate handle and names both files', () => {
      const templates = [
        { file: '/s/templates/a/text.hbs', relative: 'templates/a/text.hbs' },
        { file: '/s/templates/b/text.handlebars', relative: 'templates/b/text.handlebars' },
        { file: '/s/templates/c/other.hbs', relative: 'templates/c/other.hbs' }
      ];

      const { handles, problems } = indexTemplates(templates);

      expect(problems).toEqual(['handle @text is used by templates/a/text.hbs and templates/b/text.handlebars']);
      expect(handles.get('@text').relative).toBe('templates/a/text.hbs');
      expect(handles.has('@other')).toBe(true);
    });

    test('a reference with a variant suffix points to the template without it', () => {
      expect(handleOfFile('/x/y/text.hbs')).toBe('@text');
      expect(handleOfReference('@text--wide')).toBe('@text');
      expect(handleOfReference('@text--wide--dark')).toBe('@text');
      expect(handleOfReference('@text')).toBe('@text');
    });
  });

  describe('validation', () => {
    const validSet = {
      [MANIFEST_FILE]: manifest,
      'types/page-default.json': { name: 'default', kind: 'page', slots: { main: {} }, template: '@page' },
      'types/item-text.json': { name: 'text', kind: 'item', template: '@text--plain' },
      'types/item-teaser.json': { name: 'teaser', kind: 'item', base: 'text' },
      'types/item-widget.json': { name: 'widget', kind: 'item', delivery: 'data' },
      'templates/shell.hbs': '<html>{{{body}}}</html>',
      'templates/pages/page.hbs': '<main>{{{mainContent}}}</main>',
      'templates/items/text.hbs': '<p>{{text}}</p>'
    };
    const validate = (files) => {
      const location = path.join(root, 'set');
      writeTree(location, files);
      return validateTemplateSet(loadTemplateSet({ location }).set);
    };

    test('accepts a valid set; a derived type inherits the template, a data type needs none', () => {
      const { problems, types, handles, sources } = validate(validSet);

      expect(problems).toEqual([]);
      expect(types.get('item', 'teaser').template).toBe('@text--plain');
      expect([...handles.keys()].sort()).toEqual(['@page', '@shell', '@text']);
      expect(sources.size).toBe(3);
    });

    test('checks that the error templates are in the set', () => {
      const { problems } = validate({
        ...validSet,
        [MANIFEST_FILE]: { ...manifest, errors: { 404: { template: '@not-found' }, default: { template: '@page--error' } } }
      });

      expect(problems).toEqual(['manifest entry "errors": 404 names the template @not-found, which is not in the set']);
    });

    test('checks the search section against the types of the set', () => {
      const search = { results: 'default', items: { text: { fields: { headline: 'title' } }, quote: { fields: { text: 'text' } } } };
      const { problems } = validate({
        ...validSet,
        [MANIFEST_FILE]: { ...manifest, search },
        'types/item-text.json': { name: 'text', kind: 'item', template: '@text--plain', schema: { type: 'object', properties: { body: { type: 'string' } } } }
      });

      expect(problems).toEqual([
        'manifest entry "search": item type text defines no field headline',
        'manifest entry "search": item type quote is not in the set'
      ]);
    });

    test('checks that record pages name page types of the set', () => {
      const records = { default: { endpoint: 'jobs', key: 'id' }, text: { endpoint: 'jobs', key: 'id' } };
      const { problems } = validate({ ...validSet, [MANIFEST_FILE]: { ...manifest, records } });

      expect(problems).toEqual(['manifest entry "records": text is not a page type of the set']);
    });

    test('checks the selections of views against the types of the set', () => {
      const views = { news: { selection: { pick: 'items', type: 'text' } }, gone: { selection: { pick: 'items', type: 'quote' } } };
      const { problems } = validate({ ...validSet, [MANIFEST_FILE]: { ...manifest, views } });

      expect(problems).toEqual(['view gone: selection/type undefined item type "quote"']);
    });

    test('names the type and the missing template', () => {
      const { problems } = validate({ ...validSet, 'types/item-quote.json': { name: 'quote', kind: 'item', template: '@quote' } });

      expect(problems).toEqual(['item type quote names the template @quote, which is not in the set']);
    });

    test('names a type delivered by template that names no template', () => {
      const { problems } = validate({ ...validSet, 'types/item-quote.json': { name: 'quote', kind: 'item' } });

      expect(problems).toEqual(['item type quote names no template']);
    });

    test('names both files of a duplicate handle', () => {
      const { problems } = validate({ ...validSet, 'templates/other/text.hbs': '<p>other</p>' });

      expect(problems).toEqual([`handle @text is used by ${path.join('templates', 'items', 'text.hbs')} and ${path.join('templates', 'other', 'text.hbs')}`]);
    });

    test('reports a template with a syntax error and the error', () => {
      const { problems } = validate({ ...validSet, 'templates/items/broken.hbs': '<p>{{#if open}}</p>' });

      expect(problems).toHaveLength(1);
      expect(problems[0]).toMatch(new RegExp(`^template ${path.join('templates', 'items', 'broken.hbs').replace(/[\\/.]/g, '\\$&')} does not compile: `));
    });

    test('reports invalid type definitions and a missing shell', () => {
      const files = { ...validSet, 'types/item-bad.json': { name: 'Bad', kind: 'item' } };
      delete files['templates/shell.hbs'];

      const { problems } = validate(files);

      expect(problems).toEqual([
        'type definition Bad (item-bad.json): name must consist of lower case letters, digits and hyphens',
        'the shell template @shell is not in the set'
      ]);
    });

    describe('a set in a language whose engine is not installed', () => {
      const mustacheSet = {
        [MANIFEST_FILE]: { ...manifest, language: 'mustache' },
        'types/page-default.json': { name: 'default', kind: 'page', template: '@page' },
        'templates/shell.mustache': '<html>{{{body}}}</html>',
        'templates/page.mustache': '<main>{{title}}</main>',
        'templates/broken.mustache': '{{#open}}'
      };
      // Engines resolved from a place where none is installed
      const without = () => new EngineRegistry({ from: [path.join(root, 'server.js')] });

      test('names the package and still runs the other checks, but compiles no template', () => {
        const location = path.join(root, 'set');
        writeTree(location, { ...mustacheSet, 'types/item-quote.json': { name: 'quote', kind: 'item', template: '@quote' } });

        const { problems, sources } = validateTemplateSet(loadTemplateSet({ location }).set, without());

        expect(problems).toEqual([
          'language mustache needs the package "mustache", which is not installed',
          'item type quote names the template @quote, which is not in the set'
        ]);
        expect(sources.size).toBe(0);
      });

      test('does not load a copy of the engine the set brings along', () => {
        const location = path.join(root, 'set');
        writeTree(location, {
          ...mustacheSet,
          'node_modules/mustache/package.json': { name: 'mustache', version: '4.2.0', main: 'mustache.js' },
          'node_modules/mustache/mustache.js': 'module.exports = { parse: () => [] };'
        });

        const prepared = prepareTemplateSet({ location, engines: without() });

        expect(prepared.set).toBeNull();
        expect(prepared.problems).toEqual(['language mustache needs the package "mustache", which is not installed']);
      });

      test('with the engine installed, the same set compiles its templates', () => {
        const location = path.join(root, 'set');
        writeTree(location, mustacheSet);

        const { problems } = validateTemplateSet(loadTemplateSet({ location }).set);

        expect(problems).toHaveLength(1);
        expect(problems[0]).toMatch(/^template templates.broken\.mustache does not compile: /);
      });

      test('the server starts with the default set instead', () => {
        const location = path.join(root, 'set');
        writeTree(location, { ...mustacheSet, 'templates/broken.mustache': '{{title}}' });
        const log = { error: jest.fn(), warn: jest.fn(), info: jest.fn() };

        const prepared = selectStartSet(location, path.join(process.cwd(), 'templates'), log, undefined, without());

        expect(prepared.set.manifest.name).toBe('default');
        expect(log.error).toHaveBeenCalledWith(`Template set ${location}: language mustache needs the package "mustache", which is not installed`);
      });
    });

    test('reports every problem of a set together', () => {
      const { problems } = validate({
        ...validSet,
        'types/item-quote.json': { name: 'quote', kind: 'item', template: '@quote' },
        'templates/other/text.hbs': '',
        'templates/items/broken.hbs': '{{/if}}'
      });

      expect(problems.map(problem => problem.split(' ')[0])).toEqual(['handle', 'item', 'template']);
    });
  });

  describe('sets in this repository', () => {
    test('the default set is valid and defines the page type default with slot main and no item types', () => {
      const { set, problems } = loadTemplateSet({ location: path.join(process.cwd(), 'templates') });
      expect(problems).toEqual([]);

      const validation = validateTemplateSet(set);
      expect(validation.problems).toEqual([]);
      expect(validation.types.list().map(type => `${type.kind} ${type.name}`)).toEqual(['page default']);
      expect(validation.types.get('page', 'default').slots).toEqual({ main: {} });
    });

    test('the example set is valid', () => {
      const { set, problems } = loadTemplateSet({ location: path.join(process.cwd(), 'examples', 'example-set') });
      expect(problems).toEqual([]);

      expect(validateTemplateSet(set).problems).toEqual([]);
    });
  });

  describe('preparing and choosing a set', () => {
    const defaultLocation = path.join(process.cwd(), 'templates');
    const logger = () => ({ error: jest.fn(), warn: jest.fn(), info: jest.fn() });

    test('prepares a valid set with its types', () => {
      const prepared = prepareTemplateSet({ location: defaultLocation });

      expect(prepared.problems).toEqual([]);
      expect(prepared.set.manifest.name).toBe('default');
      expect(prepared.types.has('page', 'default')).toBe(true);
    });

    test('prepares no set when loading or validation finds problems', () => {
      const location = path.join(root, 'set');
      writeTree(location, { [MANIFEST_FILE]: manifest, 'types/x.json': { name: 'x', kind: 'item', template: '@x' } });

      const prepared = prepareTemplateSet({ location });

      expect(prepared.set).toBeNull();
      expect(prepared.types).toBeNull();
      expect(prepared.problems).toEqual([
        'the shell template @shell is not in the set',
        'item type x names the template @x, which is not in the set'
      ]);
      expect(prepareTemplateSet({ location: path.join(root, 'none') }).set).toBeNull();
    });

    test('starts with the configured set if it is valid', () => {
      const log = logger();
      const example = path.join(process.cwd(), 'examples', 'example-set');

      expect(selectStartSet(example, defaultLocation, log).set.manifest.name).toBe('example');
      expect(log.error).not.toHaveBeenCalled();
    });

    test('starts with a set assembled from its description and a bundle', () => {
      const location = path.join(root, 'description');
      const bundle = path.join(root, 'bundle');
      writeTree(location, { [MANIFEST_FILE]: manifest, 'types/page-default.json': { name: 'default', kind: 'page', template: '@page' }, 'templates/shell.hbs': '' });
      writeTree(bundle, { 'templates/pages/page.hbs': '<main></main>', 'static/css/main.css': '' });

      const prepared = selectStartSet(location, defaultLocation, logger(), bundle);

      expect(prepared.set.manifest.name).toBe('example');
      expect([...prepared.handles.keys()].sort()).toEqual(['@page', '@shell']);
      expect(prepared.set.staticDirectories).toEqual([path.join(bundle, 'static')]);
    });

    test('falls back to the default set and logs the problems of the configured one', () => {
      const log = logger();
      const location = path.join(root, 'broken');
      writeTree(location, { [MANIFEST_FILE]: { ...manifest, version: '' }, 'types/x.json': {} });

      const prepared = selectStartSet(location, defaultLocation, log);

      expect(prepared.set.manifest.name).toBe('default');
      expect(log.error).toHaveBeenCalledWith(`Template set ${location}: manifest entry "version" must be a non-empty string`);
      expect(log.warn).toHaveBeenCalled();
    });

    test('fails if the default set itself is not valid', () => {
      const location = path.join(root, 'broken');
      fs.mkdirSync(location);

      expect(() => selectStartSet(location, location, logger())).toThrow('the default template set is not valid');
      expect(() => selectStartSet(location, path.join(root, 'none'), logger())).toThrow('neither the configured nor the default template set is valid');
    });
  });
});
