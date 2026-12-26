/**
 * Tests for reading set files in JSON or YAML
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import { parseSetFile, readSetFile, findManifest, listSetFiles, MANIFEST_FILES, SetFileError } from '../../../../src/services/templates/set-files.js';

describe('Set files', () => {
  let root;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'set-files-'));
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  describe('parsing', () => {
    test('YAML gives the same data as JSON', () => {
      const json = { name: 'teaser', kind: 'item', slots: { main: {} }, schema: { type: 'object', required: ['title'] }, hidden: false, count: 3, empty: null };
      const text = [
        'name: teaser',
        'kind: item',
        'slots:',
        '  main: {}',
        'schema:',
        '  type: object',
        '  required: [title]',
        'hidden: false',
        'count: 3',
        'empty: null'
      ].join('\n');

      expect(parseSetFile(text, 'item-teaser.yaml')).toEqual(json);
      expect(parseSetFile(JSON.stringify(json), 'item-teaser.json')).toEqual(json);
    });

    test('.yml is read as YAML', () => {
      expect(parseSetFile('name: x\n', 'a.yml')).toEqual({ name: 'x' });
    });

    test('a value that looks like a date stays a string', () => {
      expect(parseSetFile('version: 2026-12-26\n', 'template-set.yaml')).toEqual({ version: '2026-12-26' });
    });

    test('comments are allowed in YAML', () => {
      expect(parseSetFile('# the teaser type\nname: teaser # inline\n', 'a.yaml')).toEqual({ name: 'teaser' });
    });

    test('a duplicate key is an error naming the file and the key', () => {
      expect(() => parseSetFile('name: a\nkind: item\nname: b\n', 'item-a.yaml')).toThrow(SetFileError);
      expect(() => parseSetFile('name: a\nkind: item\nname: b\n', 'item-a.yaml')).toThrow(/item-a\.yaml: .*duplicated mapping key.*line 3/);
    });

    test('a syntax error names the file, the line and the column', () => {
      let error;
      try {
        parseSetFile('name: a\nschema:\n  type: object\n bad: indent\n', 'item-a.yaml');
      } catch (thrown) {
        error = thrown;
      }
      expect(error).toBeInstanceOf(SetFileError);
      expect(error.message).toMatch(/^item-a\.yaml: /);
      expect(error.message).toMatch(/\(line 4, column \d+\)$/);
    });

    test('a custom tag is refused', () => {
      expect(() => parseSetFile('schema: !include other.yaml\n', 'item-a.yaml')).toThrow(/item-a\.yaml: .*unknown (scalar )?tag.*line 1/);
    });

    test('JSON errors name the file', () => {
      expect(() => parseSetFile('{ "name": ', 'item-a.json')).toThrow(/^item-a\.json: /);
    });

    test('another extension is refused', () => {
      expect(() => parseSetFile('name = "a"', 'item-a.toml')).toThrow(/item-a\.toml: cannot be read: not a set file/);
    });

    test('a file that cannot be read is named', () => {
      expect(() => readSetFile(path.join(root, 'missing.yaml'))).toThrow(/^missing\.yaml: cannot be read/);
    });
  });

  describe('the manifest', () => {
    test('is found under each accepted name', () => {
      for (const name of MANIFEST_FILES) {
        const directory = fs.mkdtempSync(path.join(root, 'set-'));
        fs.writeFileSync(path.join(directory, name), '{}');
        expect(findManifest(directory)).toEqual({ file: path.join(directory, name), problems: [] });
      }
    });

    test('without a manifest, the problem names the accepted names', () => {
      expect(findManifest(root).problems).toEqual(['the set has no manifest (template-set.json, template-set.yaml or template-set.yml)']);
    });

    test('two manifests are a problem naming both files', () => {
      fs.writeFileSync(path.join(root, 'template-set.json'), '{}');
      fs.writeFileSync(path.join(root, 'template-set.yaml'), 'name: a\n');

      const result = findManifest(root);

      expect(result.file).toBeNull();
      expect(result.problems).toEqual(['the set has more than one manifest: template-set.json, template-set.yaml; keep one']);
    });
  });

  describe('type files', () => {
    test('lists JSON and YAML files sorted, and ignores other files', () => {
      for (const name of ['page-default.json', 'item-text.yml', 'item-teaser.yaml', 'README.md']) {
        fs.writeFileSync(path.join(root, name), '{}');
      }
      expect(listSetFiles(root)).toEqual({ files: ['item-teaser.yaml', 'item-text.yml', 'page-default.json'], problems: [] });
    });

    test('the same name in two formats is a problem naming both files', () => {
      fs.writeFileSync(path.join(root, 'page-default.json'), '{}');
      fs.writeFileSync(path.join(root, 'page-default.yaml'), 'name: default\n');
      fs.writeFileSync(path.join(root, 'item-text.yaml'), 'name: text\n');
      fs.writeFileSync(path.join(root, 'item-text.yml'), 'name: text\n');

      expect(listSetFiles(root).problems).toEqual([
        'item-text.yaml and item-text.yml define the same thing; keep one',
        'page-default.json and page-default.yaml define the same thing; keep one'
      ]);
    });
  });
});
