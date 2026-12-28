/**
 * Serves the static files of a template set under its public path. Below that path no page is
 * resolved: a file the set does not contain answers with 404.
 *
 * Addresses with the current set hash as first segment (see services/templates/set-assets.js) are
 * served with a long lifetime and immutable. A segment of that form that is not the current hash and
 * no folder of the set is an outdated hash: the current file is sent with no-cache, as for addresses
 * without a hash.
 */
import express from 'express';
import { assetCacheControl } from '../config/client-cache.js';
import { SET_HASH_PATTERN, topFoldersOf } from '../services/templates/set-assets.js';

/**
 * @param {{ manifest: { publicPath: string }, staticDirectories: Array<string>, staticFiles?: Map<string, string>, hash?: string }} set
 * @param {{ assetMaxAge: number }} settings - see config/client-cache.js
 * @returns {express.Router}
 */
export function createStaticRouter(set, settings) {
  const router = express.Router();
  const publicPath = set.manifest.publicPath.replace(/\/+$/, '');
  const folders = topFoldersOf(set.staticFiles || new Map());
  const versioned = assetCacheControl(settings);
  const serve = set.staticDirectories.map(directory => express.static(directory, {
    index: false,
    redirect: false,
    dotfiles: 'ignore',
    fallthrough: true,
    setHeaders: (res) => res.set('Cache-Control', res.locals.versionedAsset ? versioned : 'no-cache')
  }));
  const withoutHash = (req, res, next) => {
    const match = /^\/([^/]+)(\/.*)$/.exec(req.url);
    if (match && SET_HASH_PATTERN.test(match[1]) && !folders.has(match[1])) {
      res.locals.versionedAsset = match[1] === set.hash;
      req.url = match[2];
    }
    next();
  };
  router.use(publicPath, withoutHash, ...serve, (req, res) => res.status(404).type('text').send('Not found'));
  return router;
}
