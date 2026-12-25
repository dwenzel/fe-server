/**
 * Tests for documents rendered with a Handlebars template set
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, test, expect, beforeAll, afterAll } from '@jest/globals';
import { prepareTemplateSet, MANIFEST_FILE } from '../../../../src/services/templates/template-set.js';
import { DocumentRenderer } from '../../../../src/services/templates/document-renderer.js';

const files = {
  [MANIFEST_FILE]: {
    name: 'doc', version: '1.0.0', language: 'handlebars', publicPath: '/assets/',
    styles: ['css/main.css'], scripts: ['/js/main.js'], shell: '@shell', shared: ['lang']
  },
  'types/page-default.json': { name: 'default', kind: 'page', slots: { main: {} }, template: '@page' },
  'types/item-text.json': { name: 'text', kind: 'item', template: '@text' },
  'types/item-data.json': { name: 'feed', kind: 'item', delivery: 'data' },
  'templates/shell.hbs': '<html{{#if locale}} lang="{{locale}}"{{/if}}><title>{{title}}</title>{{#each styles}}<link href="{{this}}">{{/each}}{{body}}{{#each scripts}}<script src="{{this}}"></script>{{/each}}</html>',
  'templates/page.hbs': '<main>{{main}}</main>',
  'templates/items/text.hbs': '<p>{{text}} {{lang.more}}</p>',
  'types/item-mail.json': { name: 'mail', kind: 'item', template: '@mail' },
  'templates/items/mail.hbs': '<a href="mailto:{{address}}" class="c-link">{{address}}</a>'
};

describe('DocumentRenderer', () => {
  let root;
  let documents;

  beforeAll(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'document-renderer-'));
    for (const [relative, content] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(root, relative)), { recursive: true });
      fs.writeFileSync(path.join(root, relative), typeof content === 'string' ? content : JSON.stringify(content));
    }
    const prepared = prepareTemplateSet({ location: root });
    expect(prepared.problems).toEqual([]);
    documents = new DocumentRenderer(prepared);
    // Unless a test passes its own, every render gets the shared document lang
    const shared = { lang: { more: 'more' } };
    const [page, item] = [documents.page.bind(documents), documents.item.bind(documents)];
    documents.page = (content, options = { shared }) => page(content, options);
    documents.item = (content, options = { shared }) => item(content, options);
  });

  afterAll(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  const text = (value) => ({ id: value, type: 'text', data: { text: value } });

  describe('error documents', () => {
    let location;
    let withErrors;

    beforeAll(() => {
      location = fs.mkdtempSync(path.join(os.tmpdir(), 'document-renderer-errors-'));
      const errorFiles = {
        ...files,
        [MANIFEST_FILE]: { ...files[MANIFEST_FILE], errors: { 404: { template: '@not-found' }, default: { template: '@error' } } },
        'templates/errors/not-found.hbs': '<h1>{{status}} {{lang.notFound}}</h1>',
        'templates/errors/error.hbs': '<h1>{{status}} {{lang.failed}}</h1>'
      };
      for (const [relative, content] of Object.entries(errorFiles)) {
        fs.mkdirSync(path.dirname(path.join(location, relative)), { recursive: true });
        fs.writeFileSync(path.join(location, relative), typeof content === 'string' ? content : JSON.stringify(content));
      }
      const prepared = prepareTemplateSet({ location });
      expect(prepared.problems).toEqual([]);
      withErrors = new DocumentRenderer(prepared);
    });

    afterAll(() => {
      fs.rmSync(location, { recursive: true, force: true });
    });

    const shared = { lang: { notFound: 'Not here', failed: 'Broken' } };

    test('renders the template of the status inside the shell, with an empty title and the locale', () => {
      expect(withErrors.hasErrorTemplate(404)).toBe(true);
      expect(withErrors.error(404, { shared, locale: 'en-GB' })).toBe('<html lang="en-GB"><title></title><link href="/assets/css/main.css">'
        + '<h1>404 Not here</h1><script src="/assets/js/main.js"></script></html>');
    });

    test('renders the default template for another status', () => {
      expect(withErrors.error(500, { shared })).toContain('<h1>500 Broken</h1>');
    });

    test('renders nothing when the set declares no error template', () => {
      expect(documents.hasErrorTemplate(404)).toBe(false);
      expect(documents.error(404, { shared })).toBeNull();
    });
  });

  test('renders a page with the templates its types name, inside the shell', () => {
    const html = documents.page({
      id: 'p', name: 'Home', metadata: { title: 'Welcome' }, locale: 'en-US',
      slots: { main: [text('one'), { id: 'f', type: 'feed', data: {} }, text('two')] },
      assets: [{ kind: 'script', src: 'https://cdn.example.org/extra.js' }, { kind: 'style', src: '/page.css' }]
    });

    expect(html).toBe('<html lang="en-US"><title>Welcome</title><link href="/assets/css/main.css"><link href="/page.css">'
      + '<main><p>one more</p><p>two more</p></main>'
      + '<script src="/assets/js/main.js"></script><script src="https://cdn.example.org/extra.js"></script></html>');
  });

  test('the shared data of a render, menus included, reaches the shell and every template', () => {
    const location = fs.mkdtempSync(path.join(os.tmpdir(), 'document-renderer-menus-'));
    const menuFiles = {
      ...files,
      [MANIFEST_FILE]: { ...files[MANIFEST_FILE], menus: { crumbs: { kind: 'breadcrumb' }, main: { kind: 'tree' } } },
      'templates/shell.hbs': '<nav>{{#each crumbs}}{{title}}/{{/each}}</nav>{{body}}',
      'templates/items/text.hbs': '<p>{{text}} {{main.[0].title}}</p>'
    };
    try {
      for (const [relative, content] of Object.entries(menuFiles)) {
        fs.mkdirSync(path.dirname(path.join(location, relative)), { recursive: true });
        fs.writeFileSync(path.join(location, relative), typeof content === 'string' ? content : JSON.stringify(content));
      }
      const withMenus = new DocumentRenderer(prepareTemplateSet({ location }));
      const menus = { crumbs: [{ title: 'Home' }, { title: 'Here' }], main: [{ title: 'First' }] };

      expect(withMenus.menuDeclarations).toEqual({ crumbs: { kind: 'breadcrumb' }, main: { kind: 'tree' } });
      expect(withMenus.page({ id: 'p', name: 'Home', slots: { main: [text('one')] } }, { shared: menus }))
        .toBe('<nav>Home/Here/</nav><main><p>one First</p></main>');
      expect(withMenus.item(text('two'), { shared: { crumbs: [], main: [{ title: 'First' }] } })).toBe('<nav></nav><p>two First</p>');
      expect(documents.menuDeclarations).toEqual({});
    } finally {
      fs.rmSync(location, { recursive: true, force: true });
    }
  });

  test('a template named by the content has no effect', () => {
    const html = documents.page({ id: 'p', name: 'Home', template: '@text', data: {}, slots: { main: [{ ...text('x'), template: '@page' }] } });

    expect(html).toContain('<title>Home</title><link href="/assets/css/main.css"><main><p>x more</p></main>');
  });

  test('renders an item by id inside the shell, without a language', () => {
    const html = documents.item({ ...text('alone'), name: 'Alone' });

    expect(html).toMatch(/^<html><title>Alone<\/title>.*<p>alone more<\/p>/);
  });

  describe('email protection', () => {
    const mail = { id: 'm', type: 'mail', data: { address: 'dev@example.org' } };
    const protectedLink = '<a href="#" class="c-link" data-mailto-token="nbjmup+efwAfybnqmf/psh" data-mailto-vector="1">dev(at)example.org</a>';
    let protecting;

    beforeAll(() => {
      const prepared = prepareTemplateSet({ location: root });
      prepared.set.manifest = { ...prepared.set.manifest, emailProtection: { at: '(at)' } };
      protecting = new DocumentRenderer(prepared);
    });

    test('a set that switches it on delivers the links of a page and of an item protected', () => {
      const shared = { lang: { more: 'more' } };
      expect(protecting.page({ id: 'p', name: 'Contact', slots: { main: [mail] } }, { shared })).toContain(protectedLink);
      expect(protecting.item(mail, { shared })).toContain(protectedLink);
    });

    test('a set without it delivers the links as rendered', () => {
      expect(documents.item(mail)).toContain('<a href="mailto:dev@example.org" class="c-link">dev@example.org</a>');
    });
  });
});
