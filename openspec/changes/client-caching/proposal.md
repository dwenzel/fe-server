## Why

Browsers and proxies get little guidance from the server about what they may keep:

- Pages and views send no `Cache-Control`. A browser or proxy then guesses a lifetime from its own rules. It may show an old page after a publication, and a proxy or CDN in front of the server is not told when content changes.
- The set's static files (styles, scripts, fonts, images below the public path) are sent with `max-age=0`. The browser asks again on every use, even though these files only change when another set is activated.
- Error answers send nothing either. A 500 might be kept by a proxy.

Only uploaded files (`/files/...`, kept for a year because their address changes with their content) and search answers (`no-store`) are handled today.

## What Changes

- **Pages and views** are sent with `Cache-Control: no-cache` and an entity tag. Browsers ask again each time and get `304 Not Modified` while nothing changed, so a publication shows up at once. An operator may choose a short `max-age` instead, and a separate lifetime for shared caches (`s-maxage`).
- **Static files of the set** get addresses that change with their content: the server adds a short content hash as a query parameter (`?v=…`).
  - The stylesheets and scripts that the manifest names for the shell get it automatically.
  - Handlebars templates get a new helper `asset` for other files.
  - A request whose `v` matches the file's current content is answered with a long lifetime and `immutable`. Without it, or with an outdated one, the file is sent with `no-cache`, as a revalidation.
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

None. The page cache, compression and the set's static files keep their behaviour; the new headers are added to their answers.

## Impact

- Code:
  - `src/middleware/pageCache.js` and the page and view delivery: set the page `Cache-Control`.
  - `src/server.js`: static files of the set, error answers, backend API.
  - `src/services/templates/document-renderer.js`: versioned styles and scripts in the shell.
  - `src/services/templates/handlebars-helpers.js`: new helper `asset`.
  - New: a settings module, and a module that hashes the set's static files per activated set.
- Docs:
  - New page `documentation/operators/client-caching.md`.
  - `settings.md` (three rows), `page-cache.md` (replace the note on the missing header).
  - `templates/helpers.md` (helper `asset`).
- CHANGELOG: Unreleased, Added.
- No breaking change. A set needs no change: its shell assets are versioned automatically.
