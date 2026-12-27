# Proposal

## Why

There is no way to read how much the in-memory caches hold. Operators who size a container's memory, or who wonder whether the page cache limit is reached, have to estimate by hand: on a test server with 1,730 pages, it took a script to find 83.9 MB of pages plus 12.8 MB brotli and 14.0 MB gzip copies, 110.7 MB counted against the 256 MB default. The memory backend already counts its entries and bytes, and the page cache already has a `status()` method, but nothing exposes them.

## What Changes

- New backend route `GET /api/v1/backend/cache/status`, with the API key, built like `GET /api/v1/backend/search/status`. It answers for each cache (`page`, `endpoints`):
  - `backend` (`memory`), `entries`, `bytes` (bodies, compressed copies and tags, as counted against the limit), `maxBytes`, `lifetime` (seconds);
  - for the page cache also `writes` and `lastWrite` (what the last content write removed), which `PageCache.status()` already gives;
  - `null` for a cache that is off (`PAGE_CACHE=off`, or no `ENDPOINTS`).
- The answer also carries `memory`: the process's `rss`, `heapUsed`, `heapTotal` and `external` in bytes, so the counted bytes can be compared with the memory actually used (JavaScript strings may take up to twice their counted size on the heap).
- `GET /api/v1/backend/status` stays as it is: it lists publications and Fortlet Publisher reads it.
- Docs: API reference, the OpenAPI document, and the operator docs on the page cache and memory sizing. They also state what is true today and easy to miss: the endpoint cache takes its limit from `PAGE_CACHE_MAX_SIZE` as well, so with endpoints configured the two caches may hold up to twice that value together.

Not part of this change: a setting of its own for the endpoint cache's size, metrics in other formats (Prometheus), and clearing caches through the API.

## Capabilities

### New Capabilities
- `cache-status`: reading the figures of the page cache and the endpoint cache, and the process memory, through the backend API.

### Modified Capabilities

## Impact

- Code: a new router `src/routers/cacheStatusRouter.js`, mounted in `src/server.js` under `/backend/cache` next to the search backend routes, which passes the page cache, the endpoint proxy and their settings; `EndpointProxy` gains a `status()` that returns its backend's figures.
- API: one new read-only backend route; no change to existing routes or answers.
- Docs: `documentation/reference/api.md`, the OpenAPI document `spec/feServerAPI.yaml` (checked by `tests/functional/openapi-spec.test.js`), `documentation/operators/page-cache.md` and `endpoints.md`; CHANGELOG.
- No new dependencies, no new settings.
