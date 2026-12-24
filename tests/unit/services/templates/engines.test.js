/**
 * Unit tests for the registry of template engines
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import { pathToFileURL } from 'url';
import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import { EngineRegistry, EngineUnavailableError, LANGUAGES, ENGINES_DIRECTORY, engines } from '../../../../src/services/templates/engines.js';

/** Installs a stand-in package below a directory, as npm would. */
function install(root, name, version) {
  const directory = path.join(root, 'node_modules', name);
  fs.mkdirSync(path.join(directory, 'lib'), { recursive: true });
  fs.writeFileSync(path.join(directory, 'package.json'), JSON.stringify({ name, version, main: 'lib/index.js' }));
  fs.writeFileSync(path.join(directory, 'lib', 'index.js'),
    'module.exports = { compile: () => () => "stand-in", parse: () => [] };');
}

describe('Template engines', () => {
  let root;
  let registry;

  beforeEach(() => {
    // Packages are resolved from a place with no node_modules of its own
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'engines-'));
    registry = new EngineRegistry({ from: [path.join(root, 'server.js')] });
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  test('knows the three languages and their extensions', () => {
    expect(LANGUAGES).toEqual({ handlebars: ['.hbs', '.handlebars'], pug: ['.pug'], mustache: ['.mustache'] });
    expect(registry.knows('pug')).toBe(true);
    expect(registry.knows('liquid')).toBe(false);
    expect(registry.extensionsOf('mustache')).toEqual(['.mustache']);
  });

  test('Handlebars is built in', () => {
    const engine = registry.load('handlebars');
    expect(typeof engine.compile('{{title}}')).toBe('string');
    expect(() => engine.compile('{{#if}}')).toThrow();
    expect(registry.libraryOf('handlebars')).toBe(engine.library);
  });

  test('an installed optional engine is loaded and kept', () => {
    install(root, 'pug', '3.0.3');
    const engine = registry.load('pug');
    expect(engine.library.compile()()).toBe('stand-in');
    expect(registry.load('pug')).toBe(engine);
    expect(registry.libraryOf('pug')).toBe(engine.library);
  });

  test('an engine installed in the directory engines/ is found after the server\'s own packages', () => {
    const enginesDirectory = path.join(root, 'engines');
    install(enginesDirectory, 'mustache', '4.2.0');
    const withEngines = new EngineRegistry({ from: [path.join(root, 'server.js'), path.join(enginesDirectory, 'index.js')] });

    expect(withEngines.load('mustache').library.parse()).toEqual([]);
    expect(() => withEngines.load('pug')).toThrow('language pug needs the package "pug", which is not installed');
  });

  test('the directory engines/ is the one of the server installation', () => {
    expect(ENGINES_DIRECTORY).toBe(path.resolve('engines'));
    expect(JSON.parse(fs.readFileSync(path.join(ENGINES_DIRECTORY, 'package.json'), 'utf8')).private).toBe(true);
  });

  test('a missing package is reported by name', () => {
    expect(() => registry.load('mustache')).toThrow(EngineUnavailableError);
    expect(() => registry.load('mustache')).toThrow('language mustache needs the package "mustache", which is not installed');
    expect(() => registry.libraryOf('mustache')).toThrow('the engine of language mustache is not loaded');
  });

  test('another major version is reported with the supported one', () => {
    install(root, 'pug', '2.0.4');
    expect(() => registry.load('pug')).toThrow('language pug needs the package "pug" in version 3, but 2.0.4 is installed');
  });

  test('a package installed after a failed load is found by the next load', () => {
    // In plain Node: the test runner's own resolver keeps failed lookups, Node does not
    const registryUrl = pathToFileURL(path.resolve('src/services/templates/engines.js')).href;
    const script = `
      import fs from 'fs';
      import path from 'path';
      const { EngineRegistry } = await import(${JSON.stringify(registryUrl)});
      const root = ${JSON.stringify(root)};
      const registry = new EngineRegistry({ from: [path.join(root, 'server.js')] });
      const results = [];
      try { registry.load('pug'); results.push('loaded'); } catch (error) { results.push(error.message); }
      const directory = path.join(root, 'node_modules', 'pug');
      fs.mkdirSync(directory, { recursive: true });
      fs.writeFileSync(path.join(directory, 'package.json'), JSON.stringify({ name: 'pug', version: '3.0.3' }));
      fs.writeFileSync(path.join(directory, 'index.js'), 'module.exports = { compile: () => () => "installed later" };');
      results.push(registry.load('pug').library.compile()());
      console.log(JSON.stringify(results));`;
    const output = execFileSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8' });
    expect(JSON.parse(output)).toEqual(['language pug needs the package "pug", which is not installed', 'installed later']);
  });

  test('the server finds the engines installed with it', () => {
    expect(typeof engines.load('pug').compile('p= title', 'page.pug')).toBe('function');
    expect(Array.isArray(engines.load('mustache').compile('{{title}}'))).toBe(true);
  });
});
