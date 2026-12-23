# Tasks

## 1. Settings and the search section

- [x] 1.1 Search settings (`SEARCH_ENGINE` off/solr/sqlite, Solr URL and credentials, timeout, query and page size limits, batch size) in `src/config/search.js`, rejecting invalid values with the setting's name; unit tests for defaults, valid and invalid values, and that credentials never appear in the settings' description
- [x] 1.2 Search section of the manifest: parse and validate types, field paths against the type schemas, index fields, filter fields, returned fields, file text fields and results type; report every problem; unit tests for a valid section, an unknown type, an unknown field and an unknown index field
- [x] 1.3 Set activation rejects an invalid search section and reports it, like invalid menus; functional test with a set whose search section names an unknown field

## 2. Documents

- [x] 2.1 Plain text from rich text (tags removed, entities decoded, block elements as spaces), reusing the HTML parser of email protection; unit tests including nested markup and entities
- [x] 2.2 Document builder for pages: mapped fields, item tree text depth first with embedded items, no shared data and no referenced independent items, locale, address, section; unit tests with nested containers and a page without a section
- [x] 2.3 Document builder for independent items and for files named for text (referring content listed); unit tests

## 3. Change notifications and queue

- [x] 3.1 `notifyingChanges` passes the write method and its arguments to listeners; the page cache listener keeps clearing as before; existing tests pass and a unit test checks the arguments
- [x] 3.2 Queue table `search_queue` in the SQLite repository and an in-memory queue for the memory repository: replace by key, due entries, attempts with exponential backoff, deletion on success; unit tests for replacement, backoff and restart (entries survive reopening the database)
- [x] 3.3 Indexer listener: page writes queue the page (and its descendants when the parent changed), removals queue deletes, independent items and file keys as designed, `clear` queues `all`; unit tests per write method

## 4. Engines

- [x] 4.1 Adapter interface and the built-in FTS5 engine: upsert, remove, removeAllExcept, query with prefix on the last term, locale and filters, snippets, counts per filter value, features; unit tests against an in-memory database, including German umlauts and query syntax in input treated as text
- [x] 4.2 Solr adapter: JSON update, delete, select with edismax and escaped text, `fq` term filters, highlighting, facets, extract for files, basic auth, timeout; unit tests against a stubbed HTTP server, including escaping and errors without details
- [x] 4.3 Solr configset in `docker/solr/` with the schema (id, kind, type, locale, address, section, title, text per language with German and English analysis, summary, date, image, dynamic filter fields, refs) and a schema version; optional Solr service in `docker-compose.yml`; verified by indexing and querying a sample document in a local Solr container

## 5. Worker and rebuild

- [x] 5.1 Worker loop: batches of due entries, build and send, retries, stop on shutdown; the status route reports engine, features, pending count, oldest entry and last error; unit tests with a failing and a recovering fake adapter
- [x] 5.2 Rebuild: backend route `POST /api/v1/backend/search/rebuild` (API key) queues `all`; the worker expands it and removes stale documents; activation with a changed search section fingerprint queues `all`; functional tests for both

## 6. Queries and results pages

- [x] 6.1 Route `GET /api/v1/search`: parameter validation and limits (400 naming the problem), adapter query, answer shape (totals, paging, hits with kind, id, type, address, title, snippet, returned fields, facet counts), 503 without detail when off, failing or timing out, `Cache-Control: no-store`; functional tests with the built-in engine
- [x] 6.2 Results pages: pages of the results type with `q` render with `search` data in their locale; without `q` without hits; unavailable flag when the engine fails; functional test with a results template
- [x] 6.3 Page cache skips requests with a `q` parameter; functional test that two different searches on the results page give different answers and that the page without `q` is cached

## 7. Integration, documentation and checks

- [x] 7.1 Functional test against Solr in CI (service container), behind a flag so local runs without Solr skip it: publish, search, unpublish, search again, engine down during a batch and recovery
- [x] 7.2 Example set: a search section, a results type and template, and a search form in `examples/example-set`; check-set style validation passes
- [ ] 7.3 Documentation: operators (settings, Solr configset, status, rebuild), templates (search section, results template data), publishers (nothing changes) and the API reference for `/api/v1/search`; documentation build passes in CI
- [ ] 7.4 All unit and functional tests, ESLint and `openspec validate --all --strict` pass

## Workflow follow-up

- Archive the change after the merge (specs `search-index`, `search-queries`, `template-deployment`).
- In the test project: a search section and results template in its set, Solr in its DDEV setup, and the header search box pointed at the results page.
