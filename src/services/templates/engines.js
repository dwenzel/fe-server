/**
 * The template languages a set can be written in, and their engines.
 *
 * Handlebars is built in: the default set, rendering by type and the document shell need it.
 * Pug and Mustache are optional: their library is loaded only when a set in that language is
 * prepared, and only from the packages installed with the server: its own (development and tests),
 * then the directory engines/ of the installation, where an operator installs an engine with npm
 * without touching the server's packages. A template set's directory is never searched, and no
 * code is ever loaded from a set.
 *
 * A loaded engine is kept for the life of the process. A failed load is not kept, so a library
 * installed while the server runs is found the next time a set is prepared.
 */
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import Handlebars from 'handlebars';
import serverLocation from './engine-location.cjs';

/**
 * The languages: the extensions of their templates, the package an optional engine needs with its
 * supported major version, and how a template is compiled for validation (throws if it does not
 * compile).
 */
const LANGUAGE_DEFINITIONS = {
  handlebars: {
    extensions: ['.hbs', '.handlebars'],
    compile: library => source => library.precompile(source)
  },
  pug: {
    extensions: ['.pug'],
    package: 'pug',
    major: 3,
    compile: library => (source, file) => library.compile(source, { filename: file })
  },
  mustache: {
    extensions: ['.mustache'],
    package: 'mustache',
    major: 4,
    compile: library => source => library.parse(source)
  }
};

/** Template languages and the file extensions of their templates. */
export const LANGUAGES = Object.fromEntries(Object.entries(LANGUAGE_DEFINITIONS)
  .map(([language, definition]) => [language, definition.extensions]));

/** An engine that is not installed, or not in a supported version. */
export class EngineUnavailableError extends Error {}

/** The directory engines/ of the server's installation, with its own package.json. */
export const ENGINES_DIRECTORY = path.resolve(path.dirname(serverLocation), '..', '..', '..', 'engines');

/** The directory of an installed package: the nearest one above its entry file with its name. */
function packageDirectory(entry, name) {
  let directory = path.dirname(entry);
  while (directory !== path.dirname(directory)) {
    const manifest = path.join(directory, 'package.json');
    if (fs.existsSync(manifest) && JSON.parse(fs.readFileSync(manifest, 'utf8')).name === name) {
      return directory;
    }
    directory = path.dirname(directory);
  }
  return null;
}

export class EngineRegistry {
  /**
   * @param {Object} [options]
   * @param {Array<string>} [options.from] - the places packages are resolved from, in this order:
   *   the server's own source tree, then the directory engines/. Tests give other places, to see
   *   an engine missing or installed later.
   */
  constructor({ from = [serverLocation, path.join(ENGINES_DIRECTORY, 'index.js')] } = {}) {
    this.requires = from.map(location => createRequire(location));
    this.loaded = new Map([['handlebars', this.engineOf('handlebars', Handlebars)]]);
  }

  /** Whether a language is known, installed or not. */
  knows(language) {
    return Object.hasOwn(LANGUAGE_DEFINITIONS, language);
  }

  /** The file extensions of a language's templates. */
  extensionsOf(language) {
    return LANGUAGE_DEFINITIONS[language].extensions;
  }

  engineOf(language, library) {
    return { language, library, compile: LANGUAGE_DEFINITIONS[language].compile(library) };
  }

  /**
   * Loads the engine of a language, or returns the one loaded before.
   * @param {string} language - a known language
   * @returns {{ language: string, library: Object, compile: function(string, string): * }}
   * @throws {EngineUnavailableError} if its package is not installed or has another major version
   */
  load(language) {
    if (this.loaded.has(language)) {
      return this.loaded.get(language);
    }
    const { package: name, major } = LANGUAGE_DEFINITIONS[language];
    const found = this.resolve(name);
    if (!found) {
      throw new EngineUnavailableError(`language ${language} needs the package "${name}", which is not installed`);
    }
    const { entry, require } = found;
    const directory = packageDirectory(entry, name);
    const version = directory ? JSON.parse(fs.readFileSync(path.join(directory, 'package.json'), 'utf8')).version : undefined;
    if (typeof version !== 'string' || Number.parseInt(version, 10) !== major) {
      throw new EngineUnavailableError(`language ${language} needs the package "${name}" in version ${major}, but ${version === undefined ? 'no version' : version} is installed`);
    }
    const engine = this.engineOf(language, require(entry));
    this.loaded.set(language, engine);
    return engine;
  }

  /** The entry file of a package and the require that found it, from the first place that has it. */
  resolve(name) {
    for (const require of this.requires) {
      try {
        return { entry: require.resolve(name), require };
      } catch {
        // not installed in this place
      }
    }
    return null;
  }

  /**
   * The library of an engine loaded before, for rendering with a prepared set.
   * @throws {EngineUnavailableError} if it was not loaded
   */
  libraryOf(language) {
    if (!this.loaded.has(language)) {
      throw new EngineUnavailableError(`the engine of language ${language} is not loaded`);
    }
    return this.loaded.get(language).library;
  }
}

/** The engines of the server: resolved from its own installation. */
export const engines = new EngineRegistry();
