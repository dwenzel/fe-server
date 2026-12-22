/**
 * Settings of managed files, the files a source uploads and the server delivers under
 * /files/<digest>/<name> (see services/files/file-store.js):
 *
 *   FILES_DIRECTORY   where the files are kept, default the directory files next to the content database
 *   FILE_MAX_SIZE     megabytes a file may have, default 100
 *   FILE_TYPES        comma-separated media types that may be uploaded, default DEFAULT_FILE_TYPES
 *   FILE_RETENTION    days an unreferenced file is kept, default 7
 */
import path from 'path';

export const FILES_PREFIX = '/files/';

export const DEFAULT_FILE_TYPES = [
  'image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/avif', 'image/svg+xml',
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/zip',
  'audio/mpeg', 'audio/mp4', 'audio/ogg', 'audio/wav',
  'video/mp4', 'video/webm'
];

export const FILE_DEFAULTS = { maxSize: 100, retention: 7 };

/** Thrown when a file setting cannot be used; names the setting. */
export class FilesConfigurationError extends Error {
  constructor(setting, message) {
    super(`${setting}: ${message}`);
    this.name = 'FilesConfigurationError';
    this.setting = setting;
  }
}

const given = value => value !== undefined && value.trim() !== '';
const MEDIA_TYPE = /^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/;

function positiveWholeNumber(setting, value, fallback) {
  if (!given(value)) {
    return fallback;
  }
  const text = value.trim();
  if (!/^[0-9]+$/.test(text) || Number(text) === 0) {
    throw new FilesConfigurationError(setting, `"${value}" is not a positive whole number`);
  }
  return Number(text);
}

function mediaTypes(value) {
  if (!given(value)) {
    return new Set(DEFAULT_FILE_TYPES);
  }
  const types = value.split(',').map(type => type.trim().toLowerCase()).filter(Boolean);
  for (const type of types) {
    if (!MEDIA_TYPE.test(type)) {
      throw new FilesConfigurationError('FILE_TYPES', `"${type}" is not a media type such as image/jpeg`);
    }
  }
  if (!types.length) {
    throw new FilesConfigurationError('FILE_TYPES', 'names no media type');
  }
  return new Set(types);
}

/**
 * The file settings of an environment.
 * @param {Object} env - e.g. process.env
 * @param {string} contentDatabase - the content database file; the files lie next to it by default
 * @returns {{ directory: string, maxSize: number, types: Set<string>, retention: number }}
 *   maxSize in bytes, retention in milliseconds
 * @throws {FilesConfigurationError}
 */
export function filesFrom(env, contentDatabase) {
  const besideDatabase = contentDatabase && contentDatabase !== ':memory:' ? path.dirname(path.resolve(contentDatabase)) : path.resolve('data');
  return {
    directory: given(env.FILES_DIRECTORY) ? path.resolve(env.FILES_DIRECTORY.trim()) : path.join(besideDatabase, 'files'),
    maxSize: positiveWholeNumber('FILE_MAX_SIZE', env.FILE_MAX_SIZE, FILE_DEFAULTS.maxSize) * 1024 * 1024,
    types: mediaTypes(env.FILE_TYPES),
    retention: positiveWholeNumber('FILE_RETENTION', env.FILE_RETENTION, FILE_DEFAULTS.retention) * 24 * 60 * 60 * 1000
  };
}
