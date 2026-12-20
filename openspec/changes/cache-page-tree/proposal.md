# Proposal

## Why

Each request that renders a page with menus reads and parses every stored page, builds the page tree from them and only then computes the menus. The cost therefore grows linearly with the size of the site, not with the size of the menus. A benchmark with the menu declarations of a large real set (nine menus, among them a four-level off-canvas tree), about 1.5 KB of data per page and an SQLite file, measured per rendered page:

| Pages | Read all pages | Build tree | Compute menus | Total |
|---|---|---|---|---|
| 100 | 2.7 ms | 0.7 ms | 1.4 ms | 5 ms |
| 1,000 | 23 ms | 2.7 ms | 4.4 ms | 30 ms |
| 5,000 | 116 ms | 16 ms | 84 ms | 216 ms |
| 20,000 | 502 ms | 72 ms | 39 ms | 613 ms |

Reading the pages is about 80 % of the total, roughly 25 µs per page. Reading only the fields menus need, extracted inside SQLite, was slower than reading whole pages. A site with several thousand pages, which the concept has to support and which performance tests are to compare with TYPO3, cannot afford this per request. The page tree changes only when pages are published or removed, so it can be kept between requests.

## What Changes

- The page tree that menus are computed from is kept in a cache between requests. It holds per page only what menus use: its place in the tree, its navigation properties, its titles and the values the active set's menus put into their entries.
- The cache is invalidated whenever a page is published, republished or removed, singly or within a batch, and when a template set is activated. Independent items and shared data do not invalidate it.
- The first request on an invalidated cache rebuilds the tree; requests arriving during a rebuild wait for that one rebuild instead of starting their own.
- The cache sits behind a small interface (get the tree, invalidate it), with an in-memory implementation in the server process. Other implementations, such as Redis for several instances sharing one database, can be added later without changing callers.
- A benchmark script measures the menu cost per request before and after, including the rendering of large menus and a synchronisation that publishes pages while pages are being read.

No API or manifest changes. Menus render exactly as before.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `template-rendering`: adds that menus follow every publication and removal of pages completed before a request, and every template set activation, and that while no page changes, computing the menus of a request does not read the stored pages.

## Impact

- `src/routers/pagesRouter.js`: takes the tree from the cache instead of reading every page per request.
- New cache module next to `src/services/templates/menus.js`: the interface and the in-memory implementation; `MenuTree` is built from a lean form of the pages.
- `src/middleware/pages.js` (publication and removal of pages, also used by batches) and the template set activation invalidate the cache.
- `src/server.js`: creates the cache and passes it on.
- New benchmark under `bench/` with a short description of how to run it; numbers before and after recorded in the design.
- Memory: the lean tree of 20,000 pages is expected to take a few MB; the design measures it.
