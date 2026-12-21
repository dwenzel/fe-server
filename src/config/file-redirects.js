/**
 * Provisional redirects of file paths to a file host (FILE_REDIRECTS), until the server manages
 * files itself. Comma-separated pairs of a path prefix and a base address:
 *
 *   FILE_REDIRECTS=/fileadmin/=https://cms.example.org,/uploads/=https://files.example.org/site
 *
 * A GET or HEAD request under a prefix is redirected to the base address followed by its path and
 * query (see routers/fileRedirectsRouter.js).
 */

/**
 * Thrown when FILE_REDIRECTS holds an entry the server cannot use.
 */
export class FileRedirectsConfigurationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'FileRedirectsConfigurationError';
  }
}

/** The path a prefix or public path covers, ending with a slash. */
const covered = (path) => (path.endsWith('/') ? path : `${path}/`);

/** Whether two paths overlap: one of them lies below or at the other. */
export function overlaps(a, b) {
  const first = covered(a);
  const second = covered(b);
  return first.startsWith(second) || second.startsWith(first);
}

function checkPrefix(prefix) {
  if (!prefix.startsWith('/') || !prefix.endsWith('/') || prefix === '/') {
    throw new FileRedirectsConfigurationError(`the prefix "${prefix}" must begin and end with "/" and must not be "/" alone`);
  }
}

function checkBase(base, prefix) {
  let url;
  try {
    url = new URL(base);
  } catch {
    throw new FileRedirectsConfigurationError(`the base address "${base}" of "${prefix}" is not an absolute address`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new FileRedirectsConfigurationError(`the base address "${base}" of "${prefix}" must use http or https`);
  }
  if (url.search || url.hash || base.includes('?') || base.includes('#')) {
    throw new FileRedirectsConfigurationError(`the base address "${base}" of "${prefix}" must not have a query or fragment`);
  }
  return base.replace(/\/+$/, '');
}

/**
 * The redirects of a configured value.
 * @param {string} [value] - e.g. process.env.FILE_REDIRECTS; empty or missing gives none
 * @returns {Array<{prefix: string, base: string}>} base without a trailing slash
 * @throws {FileRedirectsConfigurationError} naming the first entry that cannot be used
 */
export function fileRedirectsFrom(value) {
  if (value === undefined || value.trim() === '') {
    return [];
  }
  const redirects = value.split(',').map(entry => entry.trim()).filter(Boolean).map(entry => {
    const separator = entry.indexOf('=');
    if (separator === -1) {
      throw new FileRedirectsConfigurationError(`the entry "${entry}" is not of the form prefix=base`);
    }
    const prefix = entry.slice(0, separator).trim();
    const base = entry.slice(separator + 1).trim();
    checkPrefix(prefix);
    return { prefix, base: checkBase(base, prefix) };
  });
  for (let index = 0; index < redirects.length; index++) {
    for (let other = index + 1; other < redirects.length; other++) {
      if (overlaps(redirects[index].prefix, redirects[other].prefix)) {
        throw new FileRedirectsConfigurationError(`the prefixes "${redirects[index].prefix}" and "${redirects[other].prefix}" overlap`);
      }
    }
  }
  return redirects;
}

/** The path of the API, which no prefix may overlap. */
export const API_PATH = '/api/';

/**
 * The redirects to start with: those of the configured value, checked against the API and the
 * public path of the starting template set.
 * @param {string} [value] - e.g. process.env.FILE_REDIRECTS
 * @param {string} publicPath - public path of the template set the server starts with
 * @throws {FileRedirectsConfigurationError} on an unusable entry or an overlap
 */
export function startFileRedirects(value, publicPath) {
  const redirects = fileRedirectsFrom(value);
  const conflicts = overlapsWith(redirects, [API_PATH, publicPath]);
  if (conflicts.length) {
    throw new FileRedirectsConfigurationError(conflicts.map(({ prefix, path }) => `the prefix "${prefix}" overlaps "${path}"`).join('; '));
  }
  return redirects;
}

/**
 * The redirects whose prefix overlaps one of the given paths, such as the API path or the public
 * path of a template set.
 * @param {Array<{prefix: string}>} redirects
 * @param {string[]} paths
 * @returns {Array<{prefix: string, path: string}>}
 */
export function overlapsWith(redirects, paths) {
  return redirects.flatMap(({ prefix }) => paths.filter(path => overlaps(prefix, path)).map(path => ({ prefix, path })));
}
