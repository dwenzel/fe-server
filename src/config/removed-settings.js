/**
 * Settings that earlier releases read and this one ignores. The server warns about each one it
 * finds at start instead of refusing to start, so an upgrade does not fail on a leftover line.
 */
export const REMOVED_SETTINGS = {
  FILE_REDIRECTS: 'FILE_REDIRECTS is no longer supported and is ignored: the server no longer redirects file paths to a file host; see the CHANGELOG'
};

/**
 * The warnings for removed settings that are set in the environment.
 * @param {Object<string, string|undefined>} env
 * @returns {Array<string>}
 */
export function removedSettingWarnings(env) {
  return Object.entries(REMOVED_SETTINGS)
    .filter(([name]) => env[name] !== undefined && env[name].trim() !== '')
    .map(([, message]) => message);
}
