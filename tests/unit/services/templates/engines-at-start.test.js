/**
 * The server with a Handlebars set loads neither Pug nor Mustache: it starts in a plain Node
 * process whose resolve hook records every module resolved, by import or by require.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import { pathToFileURL } from 'url';
import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';

describe('Template engines at the start of the server', () => {
  let root;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'engines-at-start-'));
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  test('a Handlebars set loads neither pug nor mustache', () => {
    const serverUrl = pathToFileURL(path.resolve('src/server.js')).href;
    const script = `
      import { registerHooks } from 'module';
      // Every module the server resolves, by import or by require
      const resolved = [];
      registerHooks({
        resolve(specifier, context, nextResolve) {
          const result = nextResolve(specifier, context);
          resolved.push(result.url);
          return result;
        }
      });
      const { default: server } = await import(${JSON.stringify(serverUrl)});
      await new Promise(resolve => (server.listening ? resolve() : server.once('listening', resolve)));
      const names = ['handlebars', 'pug', 'mustache']
        .filter(name => resolved.some(url => url.includes('/node_modules/' + name + '/')));
      console.log('LOADED ' + JSON.stringify(names));
      process.exit(0);`;
    const output = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
      encoding: 'utf8',
      env: {
        ...process.env,
        NODE_ENV: 'test',
        PORT: '0',
        LOG_LEVEL: 'error',
        TEMPLATE_SET: 'examples/example-set',
        CONTENT_DATABASE: path.join(root, 'content.sqlite'),
        FILES_DIRECTORY: path.join(root, 'files'),
        SEARCH_ENGINE: 'sqlite'
      }
    });
    const line = output.split('\n').find(entry => entry.startsWith('LOADED '));

    // Handlebars shows that packages imported by the server are seen at all
    expect(JSON.parse(line.slice('LOADED '.length))).toEqual(['handlebars']);
  });
});
