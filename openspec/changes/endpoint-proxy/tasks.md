# Tasks

All commands run in the DDEV node container. After each task the unit tests, the functional tests and lint pass. Implemented after `page-cache` (uses its backend interface and memory backend).

## 1. Settings

- [ ] 1.1 Add `src/config/endpoints.js`: `ENDPOINTS` as `name=address` pairs and the four numeric settings with their defaults; named errors, reported in `server.js` before stopping. Verify with unit tests: none, one, several, address with its own query, invalid name, relative and non-http address, a name twice, zero, negative and non-numeric values.

## 2. Fetching and keeping

- [ ] 2.1 Add the endpoint service: address with the request's query appended, only `Accept` and `Accept-Language` passed on, manual redirects, timeout, size limit while reading, JSON content types only. Verify with unit tests against a stub `fetch`: the address built, headers passed and not passed, a redirect, a timeout, an answer above the size limit, `text/html`, a 404 with JSON.
- [ ] 2.2 Keep answers in a memory backend instance: within the lifetime from the entry, after it the entry with one shared background refresh, fallback within the stale limit, 502/504 beyond it, one shared fetch for concurrent misses. Verify with unit tests with a fixed clock and a stub source: each row of the table in design.md, two concurrent requests causing one source request, a failed refresh keeping the entry.

## 3. Delivery

- [ ] 3.1 Add `src/routers/endpointsRouter.js` (GET and HEAD, `X-Cache` header, 404 for unknown names) and mount it after the file redirects. Verify with unit tests of the router.
- [ ] 3.2 Add `ENDPOINTS=probe=http://localhost:8099/data` to the server environment of the functional test workflows. Verify with a functional test that starts a source on port 8099: the answer and its query, a second request kept (`HIT`), cookies not passed on, an unknown name 404, `text/html` from the source 502, and the last good answer served while the source is stopped.

## 4. Documentation and checks

- [ ] 4.1 Add the settings to the README table and a section on endpoints: purpose, local addresses, what is passed on, lifetime, refresh and fallback, language in the query, the reserved `/endpoints/` path.
- [ ] 4.2 Run the unit tests, lint, the functional tests twice and `npx -y @fission-ai/openspec validate --all --strict`, and verify that all pass.

## Workflow follow-up

- Open the planning PR to main, assigned to the user; implement after the user has merged it and after `page-cache` is implemented.
- Open the implementation PR; after the user has merged it, archive the change with a [DOC] commit directly to main.
- Then the test project's job feed uses the local addresses.
