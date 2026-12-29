/**
 * Template sets: what a frontend deploys to a server instance.
 *
 * A set is a directory with a manifest (`template-set.json`, `.yaml` or `.yml`), type definitions (`types/`),
 * templates (`templates/`, any depth) and static files (`static/`). It can be assembled from two
 * directories: the set description (manifest, types, and for instance the shell template) and a
 * bundle as the frontend builds it (templates and static files). Both may contain `templates/`
 * and `static/`.
 *
 * Only files with an extension of the set's template language are templates. Other files beside
 * them, such as fixture scripts of a pattern library, are neither loaded nor run.
 */
import fs from 'fs';
import { staticFilesOf, setHashOf } from './set-assets.js';
import path from 'path';
import { engines as installedEngines, EngineUnavailableError, LANGUAGES } from './engines.js';
import { TypeRegistry, TypeDefinitionError } from '../types/type-registry.js';
import { checkMenus } from './menus.js';
import { MANIFEST_FILES, findManifest, readSetFile } from './set-files.js';
import { checkSearchSection, checkSearchTypes } from '../search/search-section.js';
import { checkContentSecurityPolicy } from '../content-security-policy.js';
import { checkViews, checkViewTypes } from '../views/views.js';
import { viewsFrom, VIEW_DEFAULTS } from '../../config/views.js';
import { checkRecordPages, checkRecordTypes } from '../records/record-pages.js';

// Accepted names of the manifest; `template-set.json` is the name sets have used so far
export { MANIFEST_FILES };
export const MANIFEST_FILE = MANIFEST_FILES[0];

/** Template languages and the file extensions of their templates (see engines.js). */
export { LANGUAGES };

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

/** The most entries a view may answer (VIEW_MAX_ITEMS); the server refuses to start with an invalid value. */
function maxViewItems() {
  try {
    return viewsFrom(process.env).maxItems;
  } catch {
    return VIEW_DEFAULTS.maxItems;
  }
}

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
    return ['the manifest must be an object'];
  }
  const problems = [];
  // Optional entries
  if (manifest.menus !== undefined) {
    problems.push(...checkMenus(manifest.menus));
    // Menus reach the templates as shared data: a name cannot stand for both
    if (isTextList(manifest.shared) && manifest.menus && typeof manifest.menus === 'object') {
      for (const name of manifest.shared.filter(name => Object.hasOwn(manifest.menus, name))) {
        problems.push(`"${name}" names both shared data and a menu`);
      }
    }
  }
  if (manifest.emailProtection !== undefined) {
    problems.push(...checkEmailProtection(manifest.emailProtection));
  }
  if (manifest.search !== undefined) {
    problems.push(...checkSearchSection(manifest.search));
    // The search data of results pages reaches the templates as shared data named search
    const names = [...(isTextList(manifest.shared) ? manifest.shared : []),
      ...(manifest.menus && typeof manifest.menus === 'object' ? Object.keys(manifest.menus) : [])];
    if (names.includes('search')) {
      problems.push('"search" names shared data or a menu, but holds the search data of results pages');
    }
  }
  if (manifest.records !== undefined) {
    problems.push(...checkRecordPages(manifest.records));
    // The record of a record page reaches the templates as shared data named record
    const names = [...(isTextList(manifest.shared) ? manifest.shared : []),
      ...(manifest.menus && typeof manifest.menus === 'object' ? Object.keys(manifest.menus) : [])];
    if (names.includes('record')) {
      problems.push('"record" names shared data or a menu, but holds the record of record pages');
    }
  }
  if (manifest.errors !== undefined) {
    problems.push(...checkErrors(manifest.errors, manifest.language));
  }
  if (manifest.contentSecurityPolicy !== undefined) {
    problems.push(...checkContentSecurityPolicy(manifest.contentSecurityPolicy));
  }
  if (manifest.views !== undefined) {
    problems.push(...checkViews(manifest.views, { maxItems: maxViewItems(), shared: isTextList(manifest.shared) ? manifest.shared : [] }));
  }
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

/** A key of the manifest entry `errors`: an HTTP error status, or `default`. */
const isErrorKey = key => key === 'default' || (/^[45]\d\d$/.test(key));

/**
 * Checks the optional manifest entry `errors`: { "<400..599>"|default: { template: "@handle" } }.
 * Error templates render inside the shell, which only Handlebars sets have. Whether the handles
 * exist is checked with the templates of the set (validateTemplateSet).
 * @returns {Array<string>} problems
 */
export function checkErrors(entry, language) {
  const prefix = 'manifest entry "errors"';
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
    return [`${prefix} must be an object`];
  }
  const problems = [];
  if (language !== undefined && language !== 'handlebars') {
    problems.push(`${prefix} needs a set with a shell; a set in ${language} has none`);
  }
  for (const [key, value] of Object.entries(entry)) {
    if (!isErrorKey(key)) {
      problems.push(`${prefix} has the key "${key}"; keys are statuses from 400 to 599 or default`);
    }
    if (!value || typeof value !== 'object' || Array.isArray(value) || !(isText(value.template) && value.template.startsWith('@'))) {
      problems.push(`${prefix}: ${key} must be an object with the handle of a template, such as { "template": "@not-found" }`);
    }
  }
  return problems;
}

/** Keys of the manifest entry `emailProtection`. */
const EMAIL_PROTECTION_KEYS = ['shift', 'at', 'lastDot'];

/**
 * Checks the optional manifest entry `emailProtection`: { shift?: 1..9, at?: string, lastDot?: string }.
 * @returns {Array<string>} problems
 */
export function checkEmailProtection(entry) {
  const prefix = 'manifest entry "emailProtection"';
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
    return [`${prefix} must be an object`];
  }
  const problems = [];
  for (const key of Object.keys(entry).filter(key => !EMAIL_PROTECTION_KEYS.includes(key))) {
    problems.push(`${prefix} has the unknown key "${key}"; known are ${EMAIL_PROTECTION_KEYS.join(', ')}`);
  }
  if (entry.shift !== undefined && !(Number.isInteger(entry.shift) && entry.shift >= 1 && entry.shift <= 9)) {
    problems.push(`${prefix}: shift must be an integer from 1 to 9`);
  }
  for (const key of ['at', 'lastDot']) {
    if (entry[key] !== undefined && typeof entry[key] !== 'string') {
      problems.push(`${prefix}: ${key} must be text`);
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
  const found = findManifest(location);
  problems.push(...found.problems);
  if (found.file) {
    try {
      manifest = readSetFile(found.file);
    } catch (error) {
      problems.push(`the manifest ${error.file} cannot be read: ${error.reason}`);
    }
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

/**
 * Validates a loaded set: the engine of its language is installed, its type definitions form a
 * valid set, the shell and every template a type delivered by template names exist, handles are
 * unique, and every template compiles. Every problem found is reported; without the engine, the
 * templates are not compiled, but the other checks still run.
 *
 * @param {Object} set - as returned by loadTemplateSet
 * @param {import('./engines.js').EngineRegistry} [engines] - the engines installed with the server
 * @returns {{ types: TypeRegistry|null, handles: Map<string, Object>, sources: Map<string, string>, problems: Array<string> }}
 */
export function validateTemplateSet(set, engines = installedEngines) {
  const problems = [];

  let engine = null;
  try {
    engine = engines.load(set.manifest.language);
  } catch (error) {
    if (!(error instanceof EngineUnavailableError)) {
      throw error;
    }
    problems.push(error.message);
  }

  let types = null;
  try {
    types = TypeRegistry.fromDirectory(set.typesDirectory);
  } catch (error) {
    if (!(error instanceof TypeDefinitionError)) {
      throw error;
    }
    problems.push(...error.problems.map(problem => `type definition ${problem.definition}: ${problem.message}`));
  }

  const index = indexTemplates(set.templates);
  problems.push(...index.problems);
  const { handles } = index;

  if (!handles.has(handleOfReference(set.manifest.shell))) {
    problems.push(`the shell template ${set.manifest.shell} is not in the set`);
  }

  if (set.manifest.errors && typeof set.manifest.errors === 'object') {
    for (const [key, value] of Object.entries(set.manifest.errors)) {
      if (value && isText(value.template) && !handles.has(handleOfReference(value.template))) {
        problems.push(`manifest entry "errors": ${key} names the template ${value.template}, which is not in the set`);
      }
    }
  }

  if (types && set.manifest.search !== undefined) {
    problems.push(...checkSearchTypes(set.manifest.search, types));
  }

  if (types && set.manifest.views !== undefined) {
    problems.push(...checkViewTypes(set.manifest.views, types));
  }

  if (types && set.manifest.records !== undefined) {
    problems.push(...checkRecordTypes(set.manifest.records, types));
  }

  if (types) {
    for (const summary of types.list()) {
      const type = types.get(summary.kind, summary.name);
      if (type.delivery !== 'template') {
        continue;
      }
      if (!type.template) {
        problems.push(`${type.kind} type ${type.name} names no template`);
      } else if (!handles.has(handleOfReference(type.template))) {
        problems.push(`${type.kind} type ${type.name} names the template ${type.template}, which is not in the set`);
      }
    }
  }

  const sources = new Map();
  for (const template of engine ? set.templates : []) {
    let source;
    try {
      source = fs.readFileSync(template.file, 'utf8');
    } catch (error) {
      problems.push(`template ${template.relative} cannot be read: ${error.message}`);
      continue;
    }
    try {
      engine.compile(source, template.file);
      sources.set(template.file, source);
    } catch (error) {
      problems.push(`template ${template.relative} does not compile: ${error.message.split('\n')[0]}`);
    }
  }

  return { types, handles, sources, problems };
}

/**
 * Loads and validates the set at a location.
 *
 * @param {Object} options - as for loadTemplateSet
 * @param {import('./engines.js').EngineRegistry} [options.engines] - the engines installed with the server
 * @returns {{ set: Object|null, types: TypeRegistry|null, handles: Map, sources: Map, problems: Array<string> }}
 *   with set and types null if there is any problem
 */
export function prepareTemplateSet(options) {
  const loaded = loadTemplateSet(options);
  if (!loaded.set) {
    return { set: null, types: null, handles: new Map(), sources: new Map(), problems: loaded.problems };
  }
  const validation = validateTemplateSet(loaded.set, options.engines);
  if (validation.problems.length) {
    return { set: null, types: null, handles: new Map(), sources: new Map(), problems: validation.problems };
  }
  // The static files it serves and their set hash (see set-assets.js), computed once per preparation
  loaded.set.staticFiles = staticFilesOf(loaded.set.staticDirectories);
  loaded.set.hash = setHashOf(loaded.set.staticFiles);
  return { set: loaded.set, ...validation };
}

/**
 * Chooses the set a server starts with: the configured one if it is valid, otherwise the default
 * set. Problems of the configured set are logged.
 *
 * @param {string} location - the configured set location
 * @param {string} defaultLocation - the default set shipped with the server
 * @param {Object} logger
 * @param {string} [bundle] - the configured bundle the set is assembled with
 * @param {import('./engines.js').EngineRegistry} [engines] - the engines installed with the server
 * @returns {Object} the prepared set
 * @throws {Error} if neither set is valid
 */
export function selectStartSet(location, defaultLocation, logger, bundle, engines) {
  const prepared = prepareTemplateSet({ location, bundle, engines });
  if (prepared.set) {
    return prepared;
  }
  prepared.problems.forEach(problem => logger.error(`Template set ${location}: ${problem}`));
  if (path.resolve(location) === path.resolve(defaultLocation)) {
    throw new Error('the default template set is not valid');
  }
  logger.warn(`Template set ${location} is not valid; using the default set ${defaultLocation}`);
  const fallback = prepareTemplateSet({ location: defaultLocation, engines });
  if (!fallback.set) {
    fallback.problems.forEach(problem => logger.error(`Template set ${defaultLocation}: ${problem}`));
    throw new Error('neither the configured nor the default template set is valid');
  }
  return fallback;
}
