/**
 * Versioned addresses of the static files of a template set.
 *
 * When a set is prepared, one hash is computed over the relative path and content of every static
 * file it serves: the set hash. The files are then addressed as `<publicPath>/<set hash>/<file>`.
 * Relative references inside stylesheets and scripts resolve below the same versioned folder, so a
 * changed file anywhere in the set gives every file a new address, and browsers may keep files
 * addressed with the current hash for a long time (see createStaticRouter in server.js).
 */
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

/** The form of a set hash: the first 10 hexadecimal characters of a SHA-256. */
export const SET_HASH_PATTERN = /^[0-9a-f]{10}$/;

/** Files and folders whose name starts with a dot are not served (express.static, dotfiles: 'ignore'). */
const hidden = name => name.startsWith('.');

function filesBelow(directory, relative, found) {
  const entries = fs.readdirSync(path.join(directory, relative), { withFileTypes: true });
  for (const entry of entries) {
    if (hidden(entry.name)) {
      continue;
    }
    const entryPath = relative ? `${relative}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      filesBelow(directory, entryPath, found);
    } else if (entry.isFile() && !found.has(entryPath)) {
      found.set(entryPath, path.join(directory, entryPath));
    }
  }
}

/**
 * The static files a set serves, by relative path with forward slashes. A file in an earlier
 * directory hides one of the same path in a later one, as when they are served.
 * @param {Array<string>} directories - in the order they are served
 * @returns {Map<string, string>} the absolute path of each file
 */
export function staticFilesOf(directories) {
  const found = new Map();
  for (const directory of directories) {
    filesBelow(directory, '', found);
  }
  return found;
}

/**
 * The set hash of the static files of a set: SHA-256 over each file's relative path, size and
 * content, in path order, shortened to 10 hexadecimal characters.
 * @param {Map<string, string>} files - see staticFilesOf
 * @returns {string}
 */
export function setHashOf(files) {
  const hash = crypto.createHash('sha256');
  for (const relative of [...files.keys()].sort()) {
    const content = fs.readFileSync(files.get(relative));
    hash.update(`${relative}\0${content.length}\0`);
    hash.update(content);
  }
  return hash.digest('hex').slice(0, 10);
}

/**
 * The folders below the static directories, by relative path, for telling a folder of the set from
 * a set hash in an address.
 * @param {Map<string, string>} files - see staticFilesOf
 * @returns {Set<string>} the first segment of every file path that has more than one segment
 */
export function topFoldersOf(files) {
  const folders = new Set();
  for (const relative of files.keys()) {
    const slash = relative.indexOf('/');
    if (slash > 0) {
      folders.add(relative.slice(0, slash));
    }
  }
  return folders;
}

/**
 * Addresses of the static files of the active set, for the shell and the `asset` helper.
 */
export class SetAssets {
  /**
   * @param {Object} options
   * @param {string} options.publicPath - where the set's static files are served
   * @param {string} options.hash - the set hash
   * @param {Set<string>|Map<string, string>} options.files - the relative paths of its static files
   * @param {string} [options.setName] - for warnings
   * @param {{ warn: Function }} [options.logger]
   */
  constructor({ publicPath, hash, files, setName = '', logger = null }) {
    this.publicPath = publicPath.replace(/\/+$/, '');
    this.hash = hash;
    this.files = files;
    this.setName = setName;
    this.logger = logger;
    this.warned = new Set();
  }

  /**
   * The address of a file of the set: with the set hash when the set has the file, else without.
   * @param {string} file - relative to the static directory, e.g. css/site.css
   * @returns {string}
   */
  addressOf(file) {
    const relative = String(file).replace(/^\/+/, '');
    return this.files.has(relative) ? `${this.publicPath}/${this.hash}/${relative}` : `${this.publicPath}/${relative}`;
  }

  /**
   * The address for the `asset` helper: as addressOf, and a warning once per file when the set
   * does not have it.
   * @param {string} file
   * @returns {string}
   */
  helperAddressOf(file) {
    const relative = String(file).replace(/^\/+/, '');
    if (!this.files.has(relative) && !this.warned.has(relative) && this.logger) {
      this.warned.add(relative);
      this.logger.warn(`Template set ${this.setName}: the helper asset names ${relative}, which the set does not contain`);
    }
    return this.addressOf(relative);
  }
}
