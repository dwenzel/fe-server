/**
 * Unit tests: the set hash of a template set's static files and their versioned addresses
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, test, expect, beforeEach, afterEach, jest } from '@jest/globals';
import { staticFilesOf, setHashOf, topFoldersOf, SetAssets, SET_HASH_PATTERN } from '../../../../src/services/templates/set-assets.js';
import { prepareTemplateSet, MANIFEST_FILE } from '../../../../src/services/templates/template-set.js';
import { DocumentRenderer } from '../../../../src/services/templates/document-renderer.js';

const write = (root, files) => {
  for (const [relative, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, relative)), { recursive: true });
    fs.writeFileSync(path.join(root, relative), typeof content === 'string' ? content : JSON.stringify(content));
  }
};

describe('set hash', () => {
  let root;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'set-assets-'));
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  test('lists the served files; an earlier directory hides a later one; hidden files are left out', () => {
    write(root, { 'set/css/site.css': 'a', 'set/.env': 'x', 'set/.git/HEAD': 'x', 'bundle/css/site.css': 'b', 'bundle/img/logo.svg': '<svg/>' });
    const files = staticFilesOf([path.join(root, 'set'), path.join(root, 'bundle')]);

    expect([...files.keys()].sort()).toEqual(['css/site.css', 'img/logo.svg']);
    expect(files.get('css/site.css')).toBe(path.join(root, 'set', 'css', 'site.css'));
    expect(topFoldersOf(files)).toEqual(new Set(['css', 'img']));
  });

  test('has 10 hexadecimal characters and changes with any content or path', () => {
    write(root, { 'static/css/site.css': 'body {}', 'static/fonts/text.woff2': 'font' });
    const directory = path.join(root, 'static');
    const hash = setHashOf(staticFilesOf([directory]));
    expect(hash).toMatch(SET_HASH_PATTERN);
    expect(setHashOf(staticFilesOf([directory]))).toBe(hash);

    fs.writeFileSync(path.join(directory, 'fonts', 'text.woff2'), 'other font');
    const changed = setHashOf(staticFilesOf([directory]));
    expect(changed).not.toBe(hash);

    fs.renameSync(path.join(directory, 'fonts', 'text.woff2'), path.join(directory, 'fonts', 'body.woff2'));
    expect(setHashOf(staticFilesOf([directory]))).not.toBe(changed);
  });
});

describe('SetAssets', () => {
  const files = new Set(['css/site.css', 'img/logo.svg']);

  test('addresses a file of the set with the set hash, others without', () => {
    const assets = new SetAssets({ publicPath: '/assets/', hash: '1a2b3c4d5e', files });

    expect(assets.addressOf('css/site.css')).toBe('/assets/1a2b3c4d5e/css/site.css');
    expect(assets.addressOf('/img/logo.svg')).toBe('/assets/1a2b3c4d5e/img/logo.svg');
    expect(assets.addressOf('js/missing.js')).toBe('/assets/js/missing.js');
  });

  test('the helper address warns once per missing file', () => {
    const logger = { warn: jest.fn() };
    const assets = new SetAssets({ publicPath: '/assets', hash: '1a2b3c4d5e', files, setName: 'example', logger });

    expect(assets.helperAddressOf('img/logo.svg')).toBe('/assets/1a2b3c4d5e/img/logo.svg');
    expect(assets.helperAddressOf('img/missing.svg')).toBe('/assets/img/missing.svg');
    expect(assets.helperAddressOf('img/missing.svg')).toBe('/assets/img/missing.svg');
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(logger.warn.mock.calls[0][0]).toMatch(/example.*img\/missing\.svg/);
  });
});

describe('documents of a set with static files', () => {
  let root;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'set-assets-documents-'));
    write(root, {
      [MANIFEST_FILE]: {
        name: 'assets', version: '1.0.0', language: 'handlebars', publicPath: '/assets/',
        styles: ['css/site.css'], scripts: ['js/missing.js'], shell: '@shell', shared: []
      },
      'types/page-default.json': { name: 'default', kind: 'page', slots: { main: {} }, template: '@page' },
      'templates/shell.hbs': '{{#each styles}}<link href="{{this}}">{{/each}}{{#each scripts}}<script src="{{this}}"></script>{{/each}}{{body}}',
      'templates/page.hbs': '<img src="{{asset "img/logo.svg"}}"><img src="{{asset "img/missing.svg"}}">',
      'static/css/site.css': 'body {}',
      'static/img/logo.svg': '<svg/>'
    });
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  test('the shell and the helper give versioned addresses; another set gets another hash', () => {
    const logger = { warn: jest.fn() };
    const prepared = prepareTemplateSet({ location: root });
    expect(prepared.problems).toEqual([]);
    const { hash } = prepared.set;
    expect(hash).toMatch(SET_HASH_PATTERN);

    const html = new DocumentRenderer(prepared, { logger }).page({ id: 'p', type: 'default', slots: {} });
    expect(html).toBe(`<link href="/assets/${hash}/css/site.css"><script src="/assets/js/missing.js"></script>`
      + `<img src="/assets/${hash}/img/logo.svg"><img src="/assets/img/missing.svg">`);
    expect(logger.warn).toHaveBeenCalledTimes(1);

    fs.writeFileSync(path.join(root, 'static', 'css', 'site.css'), 'body { margin: 0 }');
    expect(prepareTemplateSet({ location: root }).set.hash).not.toBe(hash);
  });
});
