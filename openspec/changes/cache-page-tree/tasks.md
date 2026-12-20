## 1. Baseline

- [ ] 1.1 Add `bench/menus.mjs` with a short usage note: per-request cost of reading, building, computing and rendering the menus for 100 to 20,000 pages on SQLite, a synchronisation that publishes while rendering, and the memory of the tree; record the numbers before the change in the design

## 2. Cache

- [ ] 2.1 Add the `PageTreeCache` interface and `MemoryPageTreeCache` (lean pages, value paths as part of the key, generation number, shared rebuild, stale rebuilds not stored) with unit tests for: warm hits without reading, invalidation, other value paths, concurrent requests sharing one rebuild, a write during a rebuild
- [ ] 2.2 Invalidate the cache in `PagesMiddleware` after a page is stored or removed and in the test reset; create the cache once in `src/server.js` and pass it to every middleware and pages router `buildActive` creates
- [ ] 2.3 Take the tree in `createPagesRouter` from the cache with the value paths of the active set's menus; verify with functional tests the scenarios of "Menus follow the stored pages" (publication, republication, removal in a batch, set activation, items and shared data not reading the pages)

## 3. Measurement and integration

- [ ] 3.1 Run the benchmark after the change and record the numbers, including the synchronisation under load, in the design
- [ ] 3.2 Run `npm run lint`, `npm run test:unit` and the functional tests against a running server; verify that all pass
