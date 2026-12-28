## 1. Settings

- [ ] 1.1 New `src/config/client-cache.js`: read and check `CLIENT_CACHE_PAGE_MAX_AGE` (default 0), `CLIENT_CACHE_SHARED_MAX_AGE` (none) and `CLIENT_CACHE_ASSET_MAX_AGE` (default 31536000); a function that builds the page `Cache-Control` value. Wire it in `src/server.js`, refusing to start on an invalid value. Unit tests.

## 2. Pages and views

- [ ] 2.1 Set the page `Cache-Control` on page and view answers of status 200: rendered answers, page cache hits (plain and compressed copies), HEAD. Check that every path carries an ETag and answers 304 on a matching `If-None-Match`; add the missing ones.
- [ ] 2.2 Error answers of page and view delivery: `no-cache` for 4xx, `no-store` for 5xx (the error page renderer and the error middleware).
- [ ] 2.3 `Cache-Control: no-store` for every answer below `/api/<version>/backend/`.
- [ ] 2.4 Functional tests: default page answer, 304 on revalidation, 200 with a new ETag after a publication, view from the page cache compressed, operator lifetimes, 404, 500, backend API, `/files/` unchanged.

## 3. Static files of the set

- [ ] 3.1 New module that hashes a static file of the active set on first use (SHA-256, 10 hex characters), kept per activated set, built in `buildActive`; a missing file is warned about once per file and set.
- [ ] 3.2 `DocumentRenderer.shell`: versioned addresses for `manifest.styles` and `manifest.scripts`.
- [ ] 3.3 Handlebars helper `asset` in `src/services/templates/handlebars-helpers.js`, using the active set's hashes.
- [ ] 3.4 Static router: `public, max-age=<asset max age>, immutable` when `v` equals the current hash, otherwise `no-cache`.
- [ ] 3.5 Unit and functional tests: shell addresses, helper, unknown file, current and outdated `v`, new hashes after activating another set.

## 4. Documentation

- [ ] 4.1 New `documentation/operators/client-caching.md`: what the server sends and why, the three settings, proxies and `s-maxage` without purging. Link it in the operators navigation.
- [ ] 4.2 `documentation/operators/settings.md`: three rows; `page-cache.md`: replace the note on the missing header with a link.
- [ ] 4.3 `documentation/templates/helpers.md`: helper `asset`; note in the template set docs that shell assets are versioned automatically.
- [ ] 4.4 Example set: use `asset` once (e.g. the logo), so the functional tests and the docs share an example.
- [ ] 4.5 CHANGELOG: Unreleased, Added.

## 5. Checks

- [ ] 5.1 All unit and functional tests, ESLint, `openspec validate --all --strict`.
