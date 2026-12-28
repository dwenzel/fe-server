## 1. Settings

- [x] 1.1 New `src/config/client-cache.js`: read and check `CLIENT_CACHE_PAGE_MAX_AGE` (default 0), `CLIENT_CACHE_SHARED_MAX_AGE` (none) and `CLIENT_CACHE_ASSET_MAX_AGE` (default 31536000); a function that builds the page `Cache-Control` value. Wire it in `src/server.js`, refusing to start on an invalid value. Unit tests.

## 2. Pages and views

- [x] 2.1 Page validation: the optional `cache: { maxAge }` (0 to 31536000, no other properties), stored and delivered with the page; OpenAPI document and page schema. Manifest validation: `cache: { maxAge }` on views. Unit tests.
- [x] 2.2 Set `Cache-Control` on page and view answers of status 200 from the page's or view's lifetime, else the operator default: rendered answers, page cache hits (keep the value with the entry; plain and compressed copies), HEAD. Check that every path carries an ETag and answers 304 on a matching `If-None-Match`; add the missing ones.
- [x] 2.3 Error answers of page and view delivery: `no-cache` for 4xx, `no-store` for 5xx (the error page renderer and the error middleware).
- [x] 2.4 `Cache-Control: no-store` for every answer below `/api/<version>/backend/`.
- [x] 2.5 Functional tests: page with and without `cache`, view with a lifetime, invalid `cache` rejected, 304 on revalidation, 200 with a new ETag after a publication, view from the page cache compressed, operator lifetimes, 404, 500, backend API, `/files/` unchanged.

## 3. Static files of the set

- [x] 3.1 New module that computes the set hash at activation (SHA-256 over relative path and content of all static files, in path order, 10 hex characters), kept with the activated set, built in `buildActive`.
- [x] 3.2 `DocumentRenderer.shell`: addresses `<publicPath>/<set hash>/<file>` for `manifest.styles` and `manifest.scripts`.
- [x] 3.3 Handlebars helper `asset` in `src/services/templates/handlebars-helpers.js`, using the active set's hash; a missing file gives the address without the hash and a warning once per file and set.
- [x] 3.4 Static router: remove a first segment equal to the current set hash and send `public, max-age=<asset max age>, immutable`; remove an outdated hash-shaped segment (10 lowercase hex, no such directory) and send `no-cache`; everything else as now with `no-cache`.
- [x] 3.5 Unit and functional tests: shell addresses, relative reference from a stylesheet, helper, unknown file, current and outdated set hash, address without hash, directory that looks like a hash, new hash after activating another set.

## 4. Documentation

- [x] 4.1 New `documentation/operators/client-caching.md`: what the server sends and why, the three settings, proxies and `s-maxage` without purging. Link it in the operators navigation.
- [x] 4.2 `documentation/operators/settings.md`: three rows; `page-cache.md`: replace the note on the missing header with a link.
- [x] 4.3 Contract docs for sources: the page property `cache` and what it means for visitors after a publication; views docs: `cache` in the manifest.
- [x] 4.4 `documentation/templates/helpers.md`: helper `asset`; note in the template set docs that shell assets are versioned automatically.
- [x] 4.5 Example set: use `asset` once (e.g. the logo), so the functional tests and the docs share an example.
- [x] 4.6 CHANGELOG: Unreleased, Added.

## 5. Checks

- [x] 5.1 All unit and functional tests, ESLint, `openspec validate --all --strict`.
