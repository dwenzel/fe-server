# Tasks

All commands run in the DDEV node container. After each task the unit tests, the functional tests and lint pass.

## 1. Configuration and backend

- [ ] 1.1 Add `src/config/page-cache.js` reading `PAGE_CACHE` (`memory`, `off`), `PAGE_CACHE_LIFETIME` and `PAGE_CACHE_MAX_SIZE`, with the defaults and a named error for invalid values; report it in `server.js` and stop, as for `TIME_ZONE`. Verify with unit tests: defaults, each setting, an unknown backend, zero, negative and non-numeric values.
- [ ] 1.2 Add the memory backend (`get`, `set`, `clear`) with the size limit in bytes and least-recently-used dropping. Verify with unit tests: get after set, replacing an entry, a hit moving an entry to the end, dropping to fit, an entry larger than the limit, clear.

## 2. Page cache service

- [ ] 2.1 Add the page cache service: key from format and path, generation raised by `clear()`, entries with the day in the server's time zone and the expiry time. Verify with unit tests with a fixed clock: hit, expiry by lifetime, expiry at midnight in `Europe/Berlin` (stored 23:50, asked 00:05), a store skipped after a clear during rendering.
- [ ] 2.2 Wrap the repository so that each successful write method calls `onChange()`; clear the cache there and after a template set activation in `server.js`. Verify with unit tests: each write method calls it, a failed write does not, reads do not.

## 3. Delivery

- [ ] 3.1 Add the middleware in front of the pages router: lookup for GET and HEAD without query string, `X-Cache` header, `res.send` wrapped on a miss, and the mark in `renderResolvedPage` on its 200 path. Verify with unit tests of the middleware: hit, miss and store, HEAD from the cache, query string, POST, a 404, an unmarked response, and no cache service (`off`).
- [ ] 3.2 Verify with functional tests: the second request is a hit with the same body; HTML and JSON kept apart; a replaced page, a new page in a list, a replaced shared document and an activation are delivered at the next request; a 404 and a query string are never hits. The functional tests run with the cache on (default); `PAGE_CACHE=off` is covered by a unit test of the middleware without a cache service (both requests rendered, `X-Cache: MISS`).

## 4. Documentation and checks

- [ ] 4.1 Add the three settings to the README table and a section on the page cache: what is kept, when it is cleared, the `X-Cache` header, several processes, measuring with and without the cache.
- [ ] 4.2 Measure the start page of the local copy of a large site with the cache on and off (median of repeated requests) and note the result in the PR.
- [ ] 4.3 Run the unit tests, lint, the functional tests twice and `npx -y @fission-ai/openspec validate --all --strict`, and verify that all pass.

## Workflow follow-up

- Open the planning PR to main, assigned to the user; implement after the user has merged it.
- Open the implementation PR; after the user has merged it, archive the change with a [DOC] commit directly to main, then pin fe-server in the test project.
