/**
 * Files of a template set that people write: the manifest and the type definitions. Each may be
 * JSON or YAML. YAML is read with the core schema only, so it yields plain data as JSON would:
 * values that look like dates stay strings, custom tags are refused, and a duplicate key in a
 * mapping is an error.
 */
import fs from 'fs';
import path from 'path';
import { load as loadYaml, CORE_SCHEMA } from 'js-yaml';

/** Extensions of set files, in the order names are listed. */
export const SET_FILE_EXTENSIONS = ['.json', '.yaml', '.yml'];

/** Accepted names of the manifest. */
export const MANIFEST_FILES = SET_FILE_EXTENSIONS.map(extension => `template-set${extension}`);

/**
 * Thrown when a set file cannot be read or parsed; the message names the file.
 */
export class SetFileError extends Error {
  constructor(file, reason) {
    super(`${file}: cannot be read: ${reason}`);
    this.name = 'SetFileError';
    this.file = file;
    this.reason = reason;
  }
}

/**
 * Parses the text of a set file by the file's extension.
 * @param {string} text
 * @param {string} name - the file name, for the format and for messages
 * @returns {*} the data
 * @throws {SetFileError}
 */
export function parseSetFile(text, name) {
  const extension = path.extname(name).toLowerCase();
  if (extension === '.json') {
    try {
      return JSON.parse(text);
    } catch (error) {
      throw new SetFileError(name, error.message);
    }
  }
  if (extension === '.yaml' || extension === '.yml') {
    try {
      return loadYaml(text, { schema: CORE_SCHEMA, filename: name });
    } catch (error) {
      const position = error.mark ? ` (line ${error.mark.line + 1}, column ${error.mark.column + 1})` : '';
      throw new SetFileError(name, `${error.reason || error.message}${position}`);
    }
  }
  throw new SetFileError(name, `not a set file; use one of ${SET_FILE_EXTENSIONS.join(', ')}`);
}

/**
 * Reads and parses a set file.
 * @param {string} file - path of the file
 * @param {string} [name] - the name used in messages, default the file's base name
 * @returns {*}
 * @throws {SetFileError}
 */
export function readSetFile(file, name = path.basename(file)) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (error) {
    throw new SetFileError(name, error.message);
  }
  return parseSetFile(text, name);
}

/**
 * Finds the manifest of a set directory.
 * @param {string} directory
 * @returns {{ file: string|null, problems: Array<string> }} the path of the one manifest, or the problems
 */
export function findManifest(directory) {
  const found = MANIFEST_FILES.filter(name => fs.existsSync(path.join(directory, name)));
  if (found.length === 0) {
    return { file: null, problems: [`the set has no manifest (${listOf(MANIFEST_FILES)})`] };
  }
  if (found.length > 1) {
    return { file: null, problems: [`the set has more than one manifest: ${found.join(', ')}; keep one`] };
  }
  return { file: path.join(directory, found[0]), problems: [] };
}

/**
 * Lists the set files of a directory, such as `types/`, sorted by name, and reports names that
 * exist in more than one format.
 * @param {string} directory
 * @returns {{ files: Array<string>, problems: Array<string> }} file names (not paths)
 */
export function listSetFiles(directory) {
  const files = fs.readdirSync(directory)
    .filter(file => SET_FILE_EXTENSIONS.includes(path.extname(file).toLowerCase()))
    .sort();
  const byBase = new Map();
  for (const file of files) {
    const base = path.basename(file, path.extname(file));
    byBase.set(base, [...(byBase.get(base) || []), file]);
  }
  const problems = [...byBase.values()]
    .filter(names => names.length > 1)
    .map(names => `${names.join(' and ')} define the same thing; keep one`);
  return { files, problems };
}

function listOf(names) {
  return `${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}`;
}
