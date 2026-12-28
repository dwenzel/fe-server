## Why

Browsers and proxies get little guidance from the server about what they may keep:

- Pages and views send no `Cache-Control`. A browser or proxy then guesses a lifetime from its own rules. It may show an old page after a publication, and a proxy or CDN in front of the server is not told when content changes.
- The set's static files (styles, scripts, fonts, images below the public path) are sent with `max-age=0`. The browser asks again on every use, even though these files only change when another set is activated.
- Error answers send nothing either. A 500 might be kept by a proxy.

Only uploaded files (`/files/...`, kept for a year because their address changes with their content) and search answers (`no-store`) are handled today.

## What Changes

- **Pages and views** get a lifetime, and are sent with `Cache-Control: public, max-age=<n>`:
  - A page may carry its lifetime in the content contract: a new optional property `cache: { maxAge }`. A publisher fills it, for TYPO3 from the site's default (24 hours) or the page's own cache setting.
  - A view may declare its lifetime in the set's manifest.
  - Without a lifetime, the operator's default applies (`CLIENT_CACHE_PAGE_MAX_AGE`). Its default 0 sends `no-cache`.
  - Every answer carries an entity tag, so a browser revalidates with `304 Not Modified` once the lifetime is over.
  - An operator may add a separate lifetime for shared caches (`s-maxage`).
- **Static files of the set** get addresses that change with their content: one hash over all static files of the set, computed at activation, in the path (`/assets/<set hash>/css/site.css`).
  - The stylesheets and scripts that the manifest names for the shell get it automatically.
  - Relative references inside them (fonts, images, imports) are versioned the same way.
  - Handlebars templates get a new helper `asset` for other files.
  - A request with the current set hash is answered with a long lifetime and `immutable`. With an outdated one, or none, the current file is sent with `no-cache`.
- **Error answers**: 404 and other client errors of pages and views get `no-cache`; server errors (5xx) get `no-store`.
- **Backend API** answers get `no-store`.
- **Settings** for operators: `CLIENT_CACHE_PAGE_MAX_AGE`, `CLIENT_CACHE_SHARED_MAX_AGE`, `CLIENT_CACHE_ASSET_MAX_AGE`, with defaults that need no configuration.

Unchanged: uploaded files under `/files/`, search answers (`no-store`), and endpoint answers.

Out of scope:
- Purging proxies or CDNs when content is published. That belongs to horizontal scaling.
- Lifetimes per page type or view in the set's manifest.
- `private` or `no-store` for preview or personalised pages. The server has neither today.

## Capabilities

### New Capabilities

- `client-caching`: the caching headers the server sends for pages, views, the set's static files, error answers and the backend API, the operator settings, and the versioned addresses of the set's static files.

### Modified Capabilities

- `content-pages`: a page may carry `cache: { maxAge }`.
- `query-views`: a view in the manifest may declare `cache: { maxAge }`.

## Impact

- Code:
  - Page validation and storage: the optional `cache` property; manifest validation of views.
  - `src/middleware/pageCache.js` and the page and view delivery: set the page `Cache-Control`.
  - `src/server.js`: static files of the set, error answers, backend API.
  - `src/services/templates/document-renderer.js`: versioned styles and scripts in the shell.
  - `src/services/templates/handlebars-helpers.js`: new helper `asset`.
  - New: a settings module, and a module that computes the set hash at activation; the static router removes the hash segment.
- Docs:
  - New page `documentation/operators/client-caching.md`.
  - `settings.md` (three rows), `page-cache.md` (replace the note on the missing header).
  - `templates/helpers.md` (helper `asset`).
- CHANGELOG: Unreleased, Added.
- Publisher: fortlet-publisher can send `cache.maxAge` from TYPO3's cache settings. That is a separate change in fortlet-publisher, after this one is released.
- No breaking change. A set needs no change: its shell assets are versioned automatically. Pages without `cache` behave as today, except that they now say `no-cache` explicitly.
