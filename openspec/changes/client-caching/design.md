## Context

What the server sends today, checked in the code:

- `/files/...`: `public, max-age=31536000, immutable`, with the digest as ETag (`src/routers/filesRouter.js`).
- Pages and views: no `Cache-Control`.
  - Express adds a weak ETag to bodies it sends, and answers `304` for a matching `If-None-Match`.
  - Copies from the page cache carry a weak ETag per encoding (`src/middleware/pageCache.js`).
- The set's static files: `express.static` defaults (`public, max-age=0`, ETag, Last-Modified), mounted below the manifest's `publicPath` (`src/server.js`).
- Search: `no-store` (`src/routers/searchRouter.js`).
- Error pages and the backend API: nothing.

The shell's stylesheets and scripts are written by `DocumentRenderer.shell` from `manifest.styles` and `manifest.scripts` with the public path in front. Templates may also name further files of the set directly.

## Goals / Non-Goals

**Goals:**
- The source decides how long a page may be kept, and a view's lifetime is set with the view.
- Without lifetimes, a publication is visible at once in browsers.
- Static files of the set are not fetched again while the set stays the same.
- Errors are not kept by shared caches.
- The settings are few, have safe defaults, and are checked at start.

**Non-Goals:**
- Purging proxies or CDNs on writes; this goes with horizontal scaling.
- Lifetimes declared in the set's manifest per page type or view.
- Preview or personalised pages; the server has none.

## Decisions

### Pages and views: lifetimes from the content, `no-cache` without one

A page may carry `cache: { maxAge: <seconds> }`, from 0 to 31536000. The server sends `Cache-Control: public, max-age=<maxAge>`. When a page has no `cache`, the operator's default `CLIENT_CACHE_PAGE_MAX_AGE` applies. Its default 0 sends `no-cache`, so a server whose source sends no lifetimes stays exact.

- The lifetime is part of the content, because the source knows it. TYPO3 has a site-wide cache period (`config.cache_period`, 86400 by default) and a cache lifetime per page (`cache_timeout`). fortlet-publisher can send whichever applies, in a separate change.
- Views declare `cache: { maxAge }` in the manifest. A view answer combines many items, so its lifetime belongs to the set, next to the rest of the view's definition.
- The lifetime is kept with a page cache entry, so a hit sends the same header as the render.
- Every page and view answer carries an entity tag, and a matching `If-None-Match` is answered with 304. Express already does both for rendered bodies, and the page cache does it for its copies. The implementation checks that no path leaves it out, such as the compressed copies of the page cache, HEAD requests and view answers.

**Trade-off, chosen deliberately:** with a lifetime, a browser that holds a page shows it from its own cache until the lifetime ends. A publication then reaches that visitor after up to `maxAge`. TYPO3 behaves the same when it sends cache headers. Sources that need faster updates send a shorter lifetime, or none.

*Alternative: `no-cache` for all pages.* It is always exact, but every view of a page costs a request, even if only a short revalidation.

### Shared caches: `s-maxage` only when set

`CLIENT_CACHE_SHARED_MAX_AGE` adds `s-maxage=<n>` to pages and views. It has no default. Without purging, a proxy would keep pages for that long after a publication, so the operator chooses it knowingly. `Surrogate-Control` is not sent; it is specific to some CDNs.

### One hash per set, in the path

- **Computing the hash:**
  - Done at activation, over all static files of the set: SHA-256 over each file's relative path and content, in path order, shortened to the first 10 hex characters.
  - The set hash is kept with the activated set; a new activation computes it again.
  - It is computed from the content, not taken from the set's declared version, so a changed file always gives a new hash.
- **The address** becomes `<publicPath>/<set hash>/<file>`, for example `/assets/1a2b3c4d5e/css/site.css`.
- **Shell assets:** the shell's `styles` and `scripts` get it automatically.
- **References inside files:** relative references in stylesheets and scripts resolve below the same versioned folder. Fonts, background images and imported modules are versioned without any change to the set.
- **Helper for Handlebars:** `{{asset "img/logo.svg"}}` gives `/assets/1a2b3c4d5e/img/logo.svg`. A file that does not exist gives the address without the set hash, and the server logs a warning once per file and set.
- **Pug and Mustache:** these sets do not receive the manifest's styles and scripts from the server; they write their addresses themselves, and there is no helper. Their files keep revalidating. A Pug helper can follow if a set needs it. (Found during the implementation; the first version of this design assumed they received the shell assets.)

Answers of the static router:
- **First segment equals the current set hash:** the router removes it, serves the file, and sends `Cache-Control: public, max-age=<CLIENT_CACHE_ASSET_MAX_AGE>, immutable`. The default is 31536000 (one year).
- **First segment looks like a set hash (10 lowercase hex characters) but is not the current one, and no directory of that name exists in the set:** the router removes it and serves the current file with `no-cache`. A page still held elsewhere then gets working files, without pinning new content under an old address.
- **No set hash, or a real directory of that name:** served as now, with `no-cache`.

*Alternative: a hash per file in the query string (`?v=<hash>`), as first proposed.* It was dropped:
- Relative references inside stylesheets and scripts stay unversioned.
- A file's hash does not change when a file it refers to changes.
- A CDN set to ignore query strings would serve old files under new addresses for a year.

*Alternative: the set's declared version in the path.* It is simpler, but an operator who changes a file without changing the version would serve old content for a year.

**Trade-off:** any change to any static file gives all files new addresses, so browsers fetch them all again once. Sets are deployed as a whole, so this happens once per deployment.

### Error answers

- 404 and other 4xx answers of page and view delivery: `no-cache`.
- 5xx: `no-store`.
- Redirects keep what they send today.

### Backend API

All answers below `/api/<version>/backend/` get `Cache-Control: no-store`. They hold content and status for the source systems, and no cache should keep them.

### Settings

| Setting | Default | Values |
|---|---|---|
| `CLIENT_CACHE_PAGE_MAX_AGE` | `0` | seconds, for pages and views without a lifetime of their own; `0` sends `no-cache` |
| `CLIENT_CACHE_SHARED_MAX_AGE` | none | seconds; adds `s-maxage=<n>` to pages and views |
| `CLIENT_CACHE_ASSET_MAX_AGE` | `31536000` | seconds, for versioned static files of the set |

The values are whole numbers, `0` or more. The server does not start, and names the setting, if it cannot use a value, like the other settings.

## Risks / Trade-offs

- **Visitors may see an outdated page for up to its lifetime after a publication.** This is the cost of the lifetime, and it is documented with the `cache` property. Pages that must change quickly get a short lifetime or none.
- **Activation reads every static file of the set once to compute the hash.** For sets of a few hundred files this takes well under a second; it happens once per activation, before the set serves requests.
- **Pages kept by the page cache carry the set hash of the set that rendered them.** A set activation already clears the page cache, so pages are rendered again with the new hashes.
- **A proxy configured with `s-maxage` keeps outdated pages for that long.** This is documented next to the setting.

## Migration Plan

No migration. Pages without `cache` are revalidated, as before, but now explicitly. Lifetimes take effect once a publisher sends them and pages are published again.

## Open Questions

None.
