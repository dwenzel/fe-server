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
- A publication is visible at once in browsers, without the operator configuring anything.
- Static files of the set are not fetched again while the set stays the same.
- Errors are not kept by shared caches.
- The settings are few, have safe defaults, and are checked at start.

**Non-Goals:**
- Purging proxies or CDNs on writes; this goes with horizontal scaling.
- Lifetimes declared in the set's manifest per page type or view.
- Preview or personalised pages; the server has none.

## Decisions

### Pages and views: `no-cache` with revalidation by default

- Default `Cache-Control: no-cache`.
- Every page and view answer carries an ETag, and a matching `If-None-Match` is answered with 304. Express already does both for rendered bodies, and the page cache does it for its copies. The implementation checks that no path leaves it out, such as the compressed copies of the page cache, HEAD requests and view answers.

With the page cache, a revalidation costs a lookup and a hash comparison, so `no-cache` is cheap while staying exact.

*Alternative: a short `max-age` with `stale-while-revalidate`.* It saves requests, but a publication then reaches visitors only after that time. It stays available as a setting (`CLIENT_CACHE_PAGE_MAX_AGE`) for operators who prefer it.

### Shared caches: `s-maxage` only when set

`CLIENT_CACHE_SHARED_MAX_AGE` adds `s-maxage=<n>` to pages and views. It has no default. Without purging, a proxy would keep pages for that long after a publication, so the operator chooses it knowingly. `Surrogate-Control` is not sent; it is specific to some CDNs.

### Versioned addresses for the set's static files

- When a set is activated, the server hashes a static file of the set the first time its address is needed: SHA-256 of the content, the first 10 hex characters. The hash is kept per activated set, and a new activation starts afresh.
- The address becomes `<publicPath>/<file>?v=<hash>`.
- The shell's `styles` and `scripts` get it automatically.
- For Handlebars there is a new helper: `{{asset "img/logo.svg"}}` gives `/assets/img/logo.svg?v=1a2b3c4d5e`. A file that does not exist gives the address without `v`, and the server logs a warning once per file and set.
- Pug and Mustache templates get the versioned shell assets, but no helper. Their other files keep revalidating. A Pug helper can follow if a set needs it.

Answers for a static file of the set:
- `v` equals the current hash: `Cache-Control: public, max-age=<CLIENT_CACHE_ASSET_MAX_AGE>, immutable`. The default is 31536000 (one year).
- `v` missing or different: `Cache-Control: no-cache`, with ETag and Last-Modified as now. This keeps a page that is still cached elsewhere, with an outdated `v`, from pinning new content under an old address for a year.

*Alternative: the hash in the path (`/assets/1a2b3c/app.css`).* Relative references inside stylesheets would then also be versioned. But it needs path rewriting on the static router and breaks references that sets write by hand. The query parameter changes nothing for existing sets.

*Alternative: the set's version instead of a content hash.* It is simpler, but every release of the set would invalidate all files, and an operator who changes a file without changing the version would serve old content for a year.

Relative references inside stylesheets, such as fonts, are not versioned. They keep revalidating, as now.

### Error answers

- 404 and other 4xx answers of page and view delivery: `no-cache`.
- 5xx: `no-store`.
- Redirects keep what they send today.

### Backend API

All answers below `/api/<version>/backend/` get `Cache-Control: no-store`. They hold content and status for the source systems, and no cache should keep them.

### Settings

| Setting | Default | Values |
|---|---|---|
| `CLIENT_CACHE_PAGE_MAX_AGE` | `0` | seconds; `0` sends `no-cache`, more sends `max-age=<n>` |
| `CLIENT_CACHE_SHARED_MAX_AGE` | none | seconds; adds `s-maxage=<n>` to pages and views |
| `CLIENT_CACHE_ASSET_MAX_AGE` | `31536000` | seconds, for versioned static files of the set |

The values are whole numbers, `0` or more. The server does not start, and names the setting, if it cannot use a value, like the other settings.

## Risks / Trade-offs

- **More revalidation requests than with a lifetime.** They are small (304 without a body), and the page cache answers them. An operator can trade this for freshness with `CLIENT_CACHE_PAGE_MAX_AGE`.
- **Hashing costs reading each referenced file once per activation.** It happens lazily, for referenced files only, and is kept for the set's lifetime.
- **Pages kept by the page cache carry the hashed addresses of the set that rendered them.** A set activation already clears the page cache, so pages are rendered again with the new hashes.
- **A proxy configured with `s-maxage` keeps outdated pages for that long.** This is documented next to the setting.

## Migration Plan

No migration. With the defaults, browsers revalidate pages as before, but explicitly, and keep the shell's assets.

## Open Questions

None.
