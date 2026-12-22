# Proposal

## Why

The server renders every page on every request: it reads the page, resolves its selections and renders the templates. On a local copy of a large site, a start page with several lists takes 70–80 ms through the local router, with outliers up to 400 ms, while the CMS that publishes it serves its cached page in about 47 ms. For meaningful load tests against such a CMS, and for production, the server needs a cache of rendered pages that never serves outdated content.

## What Changes

- The server keeps the responses of page paths (HTML and JSON, status 200) in a page cache and serves later requests for the same path and format from it.
- **Correctness:** every content write clears the whole cache. This covers pages, items, shared documents, their publication, and also a template set activation and the test reset. In addition, every entry expires at the next midnight in the server's time zone (`TIME_ZONE`), because selections may depend on the day.
- **Configuration**, global:
  - `PAGE_CACHE` names the backend: `memory` (default) or `off`;
  - `PAGE_CACHE_LIFETIME` is the default time an entry is kept, in seconds (default 86400), always ending at midnight at the latest;
  - `PAGE_CACHE_MAX_SIZE` is the most memory the memory backend uses, in MB (default 256); the entries used least recently are dropped first.
- **Backends are exchangeable** behind one interface. Only the memory backend is part of this change; a shared backend (for example Redis) can follow without changing the delivery.
- Requests with a query string, methods other than GET and HEAD, and responses other than 200 are neither stored nor served from the cache.
- A response header `X-Cache: HIT` or `MISS` tells whether the cache answered, so load tests can tell both cases apart.

## Capabilities

### New Capabilities

- `page-cache`: keeping rendered page responses between requests, their invalidation, expiry and configuration.

### Modified Capabilities

None. Delivered content stays the same; only how often it is rendered changes.

## Impact

- New `src/services/cache/`: the cache interface, the memory backend, configuration from the environment (`src/config/`).
- `src/routers/pagesRouter.js`: page paths look up and store responses.
- Write paths (`src/services/storage/` or the content store) and `src/server.js` (activation, test reset): clear the cache after a write.
- README: settings table and a section on the page cache. `spec/feServerAPI.yaml` is unchanged (the backend API is not affected).
- Tests: unit tests for the memory backend (expiry, midnight, size limit, clearing) and the configuration; functional tests that a write, an activation and a reset make the next request render again.
- Deployments with several server processes: the memory backend is per process and is cleared only by writes to that process. Such deployments need a shared backend or `PAGE_CACHE=off`.
