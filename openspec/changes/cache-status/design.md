# Design

## Context

`MemoryCacheBackend.status()` gives `{ entries, tags, size, maxSize }`; `PageCache.status()` adds `writes` and `lastWrite`. Neither is reachable from outside. The endpoint proxy creates its own `MemoryCacheBackend`, with `maxSize` from `PAGE_CACHE_MAX_SIZE`, and keeps its lifetime in milliseconds in its settings. `GET /api/v1/backend/search/status` is the model for a read-only backend status route.

## Decisions

**A route of its own, not a field in `/backend/status`.** `/backend/status` lists publications and Fortlet Publisher compares it with its own records; it can be large and is read for another purpose. Cache figures change with every request. `/backend/cache/status` keeps the two apart and leaves room for later cache routes (for example clearing) under `/backend/cache`.

**Names in the answer.** `bytes` and `maxBytes` instead of the backend's `size`/`maxSize`, so the unit is in the name; `lifetime` in seconds for both caches (the endpoint proxy keeps milliseconds internally). `tags` (the number of distinct tags) is passed through for the page cache, where tags drive invalidation. Example:

```json
{
  "page": { "backend": "memory", "entries": 1730, "tags": 5210, "bytes": 116080000, "maxBytes": 268435456, "lifetime": 86400, "writes": 42, "lastWrite": { "cause": "write", "all": false, "tags": 2, "removed": 3 } },
  "endpoints": { "backend": "memory", "entries": 4, "tags": 0, "bytes": 81200, "maxBytes": 268435456, "lifetime": 300 },
  "memory": { "rss": 402653184, "heapTotal": 310378496, "heapUsed": 287309824, "external": 3145728 }
}
```

`lastWrite` is passed on as `PageCache` records it today; its shape is not changed here.

**Where the figures come from.** The router gets two functions, `pageCacheStatus()` and `endpointCacheStatus()`, each returning the figures or `null`, plus `memoryUsage` (default `process.memoryUsage`), so it can be tested without a server. `EndpointProxy` gets `status()`, returning its backend's figures and its lifetime. `server.js` wires them, as it does for the search router.

**Target guard.** The route is a GET under `/backend`; the existing target guard only refuses writes meant for another target, so nothing changes there.

## Risks / Trade-offs

- The figures are what the backend counts (string lengths of bodies and copies), not heap bytes. The `memory` block is there to show the difference; the docs say so.
- The process memory includes everything else the server holds (content database cache, search engine), so it is a comparison, not a breakdown.
- Doubling: the endpoint cache's limit equals the page cache's. This change only reports and documents it; a separate setting would be its own change.
