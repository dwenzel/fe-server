# Design

## Context

- `src/routers/pagesRouter.js` resolves a path through the page tree (`req.resolvedPage`), delivers the page with its item tree and selections, and renders it (`renderResolvedPage`). The format comes from `determineResponseFormat(req)` (HTML or JSON).
- The page tree of the menus is already kept between requests (`MemoryPageTreeCache`) and invalidated after page writes and the test reset.
- Every content write goes through the repository (`ContentRepository`): `replacePage`, `removePage`, `replaceIndependentItem`, `removeIndependentItem`, `putShared`, `removeShared`, `clear`. Batches and publishing use the same methods. A template set activation rebuilds the routers in `src/server.js`.
- Selections may depend on the day (`relative-date-filters`); the server's time zone is `TIME_ZONE` (`src/config/time.js`).

## Goals / Non-Goals

**Goals:**
- No outdated page is served: every write clears the cache, and no entry outlives its day.
- The backend can be replaced without touching the delivery code.
- Load tests can tell cached and rendered responses apart and can switch the cache off.

**Non-Goals:**
- Clearing only the pages a write affects: selections, menus and shared documents make that dependency graph large; clearing everything is correct and simple, and writes are rare compared with reads.
- A per-page lifetime set by the publisher. The configuration leaves room for it later.
- Caching the API (`/api/v1/...`), the public query, or items delivered by id.
- A shared backend (Redis); only its place in the design.
- HTTP caching headers for browsers and proxies (`Cache-Control`, `ETag`).

## Decisions

### Lookup before path resolution, storing after rendering

A middleware in front of the pages router builds the key from the format and the path (`html:/about`). On a hit it answers at once, so neither the path resolution nor the rendering runs. On a miss, it wraps `res.send` for the request.

`renderResolvedPage` marks the request as cacheable (`res.locals.pageCache = true`) only on its 200 path. The wrapped `send` stores the body with its content type only if that mark is set. This keeps 404 pages, errors, item and list routes out of the cache without the middleware knowing the routes.

Alternative considered: caching inside `renderResolvedPage`. Rejected: the path resolution would still run on every hit, and the cache code would mix with rendering.

### Clearing through the repository

A small wrapper around the repository calls `onChange()` after each successful write method. The cache clears itself there, and `server.js` clears it after an activation; the test reset already calls `repository.clear()`. All writers are covered in one place, including batches and publishing and any write method added later to the wrapper's list.

Alternative considered: clearing in each middleware (pages, items, shared). Rejected: easy to miss a path; publishing and batches already have their own.

### Generation counter against stale stores

The cache keeps a generation number that each clear raises. A request notes the generation when it starts, and the store is skipped if the number changed meanwhile. A response rendered from content read before a write is then never stored after it.

### Expiry by day, not by computed midnight

Each entry stores the date it was made on in the server's time zone, and its expiry time from the lifetime. A lookup treats an entry as expired if the current date in that time zone differs from that date, or the expiry time has passed.

Comparing dates avoids computing the instant of the next midnight, which shifts with daylight saving time. Formatting the date costs about a microsecond per lookup.

### Backend interface

```js
class PageCacheBackend {
  async get(key)                // → { body, contentType, day, expiresAt } | undefined
  async set(key, entry)         // stores or replaces
  async clear()                 // removes all entries
}
```

The page cache service holds the generation, the day and lifetime rules and the `X-Cache` header, and uses a backend for storage. `memory` is a `Map` used in order of use: a hit moves the entry to the end, and the first entries are dropped while the total body size, measured in bytes, exceeds the limit. `off` means no cache service at all: the middleware only sets `X-Cache: MISS`.

The interface is asynchronous so that a networked backend fits. A shared backend would also need to share the generation, which is left to its own change.

### Configuration

`src/config/page-cache.js` reads `PAGE_CACHE`, `PAGE_CACHE_LIFETIME` and `PAGE_CACHE_MAX_SIZE`. It throws a named error for invalid values, which `server.js` reports before stopping, as it does for `TIME_ZONE`.

The defaults are memory, one day and 256 MB. A page of the local copy of a large site is 50–100 KB, so 256 MB holds a few thousand pages.

## Risks / Trade-offs

- [Several server processes behind one address: a write reaches one process, the others serve old pages until midnight or their lifetime ends] → Documented. Such deployments set `PAGE_CACHE=off` or wait for a shared backend.
- [Many writes in a row (a batch) clear the cache many times] → Clearing is cheap. Pages are rendered again as they are requested, so a batch costs no more than without the cache.
- [Memory use] → Bounded by `PAGE_CACHE_MAX_SIZE`, counting bodies only. The overhead of keys and objects is small in comparison.
- [A rendering that depends on something other than content, path and format, for example the request's host] → The rendering uses none today. A future one must become part of the key.
- [Per-request logging] → `renderResolvedPage` logs four info lines per request. A hit skips them; whether they should stay at info level is a separate question.

## Migration Plan

The cache is on by default after the update. Delivered content does not change. Deployments with several processes set `PAGE_CACHE=off` before updating. Rollback: `PAGE_CACHE=off`.
