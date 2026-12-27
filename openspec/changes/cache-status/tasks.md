# Tasks

## 1. Figures

- [x] 1.1 `EndpointProxy.status()`: the backend's figures and the lifetime in seconds; unit tests
- [x] 1.2 A function that maps backend figures to the answer's names (`bytes`, `maxBytes`, `lifetime` in seconds); unit tests

## 2. Route

- [x] 2.1 `src/routers/cacheStatusRouter.js`: `GET /status` with the API key, `page`, `endpoints` (each `null` when off) and `memory`; unit tests with stub sources
- [x] 2.2 Mount it under `/backend/cache` in `server.js`, next to the search backend routes, and wire the page cache and the endpoint proxy
- [x] 2.3 Functional tests: 401 without key; figures before and after a page is rendered and after a write clears it (the functional server runs with both caches on; caches that are off are covered by the unit tests)

## 3. Docs

- [x] 3.1 `spec/feServerAPI.yaml`: the route and its answer schema (the OpenAPI test passes)
- [x] 3.2 `documentation/reference/api.md`: the route
- [x] 3.3 `documentation/operators/page-cache.md` and `endpoints.md`: how to read the figures, counted bytes vs. heap, and that the endpoint cache's limit equals `PAGE_CACHE_MAX_SIZE`
- [x] 3.4 CHANGELOG, Unreleased

## 4. Checks

- [x] 4.1 Unit and functional tests, ESLint, `openspec validate --strict`
