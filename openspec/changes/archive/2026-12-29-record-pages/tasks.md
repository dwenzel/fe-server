# Tasks

## 1. Declarations in the manifest

- [x] 1.1 Read `records` from the manifest in `src/services/templates/template-set.js` and check it as the "Record pages in the manifest" requirement says (page type of the set, `endpoint` and `key` present, valid endpoint name, `match` value, non-empty `separator`, `segment` a valid slug), each problem naming the page type and the option; verify with unit tests for each problem and for a set without `records`
- [x] 1.2 Reserve `record` as a shared data and menu name in sets with record pages, as `search` is; verify with a unit test that the set is refused and the problem names `record`
- [x] 1.3 Document the `records` section in `documentation/templates/` (new page `record-pages.md`, linked from the manifest reference and the template index) and note `record` in `shared-data.md`; verify the docs build in CI and the links by reading

## 2. Key extraction and lookup

- [x] 2.1 Add a record service in `src/services/records/` that takes the key from the remaining segments (segment, one record part, limits of 200 characters and the allowed characters, `match` and `separator`); verify with unit tests for every scenario of "Form of a record address" and "Addresses that name no record", including that no lookup happens for parts outside the limits
- [x] 2.2 Give `EndpointProxy` a method that returns the answer with its age (or expiry) and cache state, sharing keep, refresh, fallback and request sharing with `answer()`; verify with unit tests for HIT, STALE and MISS and that `/endpoints/<name>` behaves as before
- [x] 2.3 Look a record up in the parsed answer (dot path `list`, key compared as text), with an index per kept body (`WeakMap` on the body buffer); treat a missing or non-list `list` as not usable and log it; verify with unit tests for known and unknown keys, a missing list, a number key in the source and that one body is parsed once
- [x] 2.4 Warn at activation for record pages whose endpoint the server does not configure, and give their record addresses no lookup (404); verify with a unit test of the warning and of the 404 path

## 3. Resolution and rendering

- [x] 3.1 In `src/middleware/pages/slugResolver.js`, after `resolveNearest`, resolve the remaining segments below a declared page through the record service: on success set `req.resolvedPage` and `req.record`, on an unknown record keep `req.nearestPage`, on a source failure carry 502 or 504; verify with unit tests of the resolver for each outcome and that addresses without a record page resolve as before
- [x] 3.2 In `src/routers/pagesRouter.js`, add `record` (fields and `key`) to the shared data of the render and to the page JSON, and answer source failures with `sendErrorPage` 502/504 in the context of the page; verify with unit tests of the router and that the page at its own address has no `record`
- [x] 3.3 Pass `min(page lifetime, remaining endpoint lifetime)` to `markPageResponse`, and do not keep an answer rendered from a stale endpoint answer (settle the open question about lifetime 0 in the page cache); verify with unit tests of the page cache entry lifetime and of the `Cache-Control` header for a record address
- [x] 3.4 Wire the record service in `src/server.js` (endpoint proxy, active set, pages router); verify the server starts with and without `ENDPOINTS`
- [x] 3.5 Functional tests with a stub source (as `tests/functional/endpoints.test.js` does) and a set with a record page: known record renders with `record.title` and `record.key`, unknown key 404 with the page context, wrong segment and deeper address 404, JSON delivery, second request `X-Cache: HIT`, republishing the page clears it, source down with nothing kept 504; verify `npm run test:functional` passes
- [x] 3.6 Describe in `documentation/operators/endpoints.md` that record pages read the kept endpoint answers, and in `documentation/operators/page-cache.md` and `client-caching.md` the lifetime of record addresses; verify by reading the linked sections

## 4. Integration

- [x] 4.1 CHANGELOG entry under Unreleased (Added), with the manifest example; verify unit and functional tests, lint and `openspec validate --all --strict` pass
- [x] 4.2 Grep the change for client or project names before committing; verify no internal names appear

## Workflow follow-up

- Archive the change after the merge (sync `record-pages`, `page-delivery` and `template-deployment`).
- In the test project: a page type for the job detail page declared under `records` (endpoint `jobs`, list `data`, key `id`, segment and `match: last`), the mapping of the detail page to that type, `data-detail-path` and `data-detail-id` from `record` in the career app template, and the document title from `record.title`.
