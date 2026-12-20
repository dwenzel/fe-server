/**
 * Template sets: what a frontend deploys to a server instance.
 *
 * A set is a directory with a manifest (`template-set.json`), type definitions (`types/`),
 * templates (`templates/`, any depth) and static files (`static/`). It can be assembled from two
 * directories: the set description (manifest, types, and for instance the shell template) and a
 * bundle as the frontend builds it (templates and static files). Both may contain `templates/`
 * and `static/`.
 *
 * Only files with an extension of the set's template language are templates. Other files beside
 * them, such as fixture scripts of a pattern library, are neither loaded nor run.
 */
import fs from 'fs';
import path from 'path';

export const MANIFEST_FILE = 'template-set.json';

/** Template languages and the file extensions of their templates. */
export const LANGUAGES = {
  handlebars: ['.hbs', '.handlebars'],
  pug: ['.pug'],
  mustache: ['.mustache']
};

/** Manifest entries and how each is checked. */
const MANIFEST_ENTRIES = {
  name: value => isText(value) || 'must be a non-empty string',
  version: value => isText(value) || 'must be a non-empty string',
  language: value => Object.hasOwn(LANGUAGES, value) || `must be one of: ${Object.keys(LANGUAGES).join(', ')}`,
  publicPath: value => (isText(value) && /^\/[^?#]*$/.test(value) && value !== '/') || 'must be a URL path below the root, such as /assets',
  styles: value => isTextList(value) || 'must be a list of paths',
  scripts: value => isTextList(value) || 'must be a list of paths',
  shell: value => (isText(value) && value.startsWith('@')) || 'must be the handle of a template, such as @shell',
  shared: value => isTextList(value) || 'must be a list of names'
};

function isText(value) {
  return typeof value === 'string' && value.trim() !== '';
}

function isTextList(value) {
  return Array.isArray(value) && value.every(isText);
}

/**
 * Checks a manifest and reports every missing or invalid entry.
 * @param {*} manifest
 * @returns {Array<string>} problems
 */
export function checkManifest(manifest) {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    return ['the manifest must be a JSON object'];
  }
  const problems = [];
  for (const [entry, check] of Object.entries(MANIFEST_ENTRIES)) {
    if (manifest[entry] === undefined) {
      problems.push(`manifest entry "${entry}" is missing`);
      continue;
    }
    const result = check(manifest[entry]);
    if (result !== true) {
      problems.push(`manifest entry "${entry}" ${result}`);
    }
  }
  return problems;
}

/**
 * Lists the files below a directory, depth first in name order, as paths relative to it.
 */
function listFiles(directory, relative = '') {
  const entries = fs.readdirSync(path.join(directory, relative), { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name));
  const files = [];
  for (const entry of entries) {
    const entryPath = path.join(relative, entry.name);
    if (entry.isDirectory()) {
      files.push(...listFiles(directory, entryPath));
    } else if (entry.isFile()) {
      files.push(entryPath);
    }
  }
  return files;
}

function isDirectory(location) {
  try {
    return fs.statSync(location).isDirectory();
  } catch {
    return false;
  }
}

/**
 * Loads a template set from its location, without validating its templates and types.
 *
 * @param {Object} options
 * @param {string} options.location - directory of the set, or of its description
 * @param {string} [options.bundle] - directory of the frontend bundle the set is assembled with
 * @returns {{ set: Object|null, problems: Array<string> }} the set, or null and every problem found
 */
export function loadTemplateSet({ location, bundle } = {}) {
  const problems = [];
  if (!location || !isDirectory(location)) {
    return { set: null, problems: [`the set location ${location} is not a directory`] };
  }
  if (bundle !== undefined && !isDirectory(bundle)) {
    problems.push(`the bundle location ${bundle} is not a directory`);
  }

  let manifest = null;
  const manifestPath = path.join(location, MANIFEST_FILE);
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  } catch (error) {
    problems.push(error.code === 'ENOENT'
      ? `the set has no manifest ${MANIFEST_FILE}`
      : `the manifest ${MANIFEST_FILE} cannot be read: ${error.message}`);
  }
  if (manifest !== null) {
    problems.push(...checkManifest(manifest));
  }

  const typesDirectory = path.join(location, 'types');
  if (!isDirectory(typesDirectory)) {
    problems.push('the set has no directory types/');
  }
  if (problems.length) {
    return { set: null, problems };
  }

  const parts = bundle === undefined ? [location] : [location, bundle];
  const extensions = LANGUAGES[manifest.language];
  const templates = [];
  const staticDirectories = [];
  for (const part of parts) {
    const templateDirectory = path.join(part, 'templates');
    if (isDirectory(templateDirectory)) {
      for (const file of listFiles(templateDirectory)) {
        if (extensions.includes(path.extname(file).toLowerCase())) {
          templates.push({ file: path.join(templateDirectory, file), relative: path.join('templates', file), part });
        }
      }
    }
    const staticDirectory = path.join(part, 'static');
    if (isDirectory(staticDirectory)) {
      staticDirectories.push(staticDirectory);
    }
  }

  return {
    set: {
      manifest,
      location,
      bundle: bundle === undefined ? null : bundle,
      typesDirectory,
      templates,
      staticDirectories
    },
    problems
  };
}

/**
 * The handle of a template file: `@` and the file name without extension.
 * @param {string} file
 * @returns {string}
 */
export function handleOfFile(file) {
  return `@${path.basename(file, path.extname(file))}`;
}

/**
 * The handle a reference such as `@text--wide` points to: the part before a `--` suffix.
 * @param {string} reference
 * @returns {string}
 */
export function handleOfReference(reference) {
  const index = typeof reference === 'string' ? reference.indexOf('--') : -1;
  return index > 0 ? reference.slice(0, index) : reference;
}

/**
 * Indexes the templates of a set by handle. Two templates with the same handle are a problem
 * naming both files; the first one keeps the handle.
 *
 * @param {Array<{file: string, relative: string}>} templates
 * @returns {{ handles: Map<string, Object>, problems: Array<string> }}
 */
export function indexTemplates(templates) {
  const handles = new Map();
  const problems = [];
  for (const template of templates) {
    const handle = handleOfFile(template.file);
    if (handles.has(handle)) {
      problems.push(`handle ${handle} is used by ${handles.get(handle).relative} and ${template.relative}`);
      continue;
    }
    handles.set(handle, { ...template, handle });
  }
  return { handles, problems };
}
