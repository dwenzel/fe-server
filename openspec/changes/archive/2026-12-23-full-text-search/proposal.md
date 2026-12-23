# Proposal

## Why

The sites Fortlet delivers need a full text search: the search box of a typical set renders, but nothing answers it. Crawling the own site from outside would guess structure from HTML and miss removals, and a search engine built into the server could not offer what sites expect (stemming, typo tolerance, facets, text of PDFs). Fortlet holds the structured content at the moment it is written, so it can build clean index documents itself and leave searching to a dedicated engine.

## What Changes

- A template set MAY declare a `search` section in its manifest: which page and item types are indexed, which of their fields go into which index field, which fields serve as filters, and which page type shows search results.
- The server builds index documents from what it stores: one per page of a configured type, with the text of its item tree gathered in, and one per independent item of a configured type. Rich text is reduced to plain text. Files that indexed content refers to MAY be indexed with their text.
- After each content write or removal the server queues the affected documents and sends them to the configured search engine in the background. The queue is kept in the content database and retried, so an unreachable engine never blocks or fails publishing.
- Search engines are exchangeable adapters. The first are Solr (stemming, facets, prefix and spelling features as Solr offers them, text of PDFs through Solr's extraction) and a small built-in engine on SQLite FTS5 for small sites and tests, with fewer features. Search is off unless an engine is configured.
- A public query route (`/api/v1/search`, next to the public queries of items and pages) answers searches as JSON: text, locale, filters by type and section, paging; hits with address, title, snippet and the configured fields. The engine itself is never reachable by visitors.
- A page of the results type renders the hits of the query in its address with the set's templates; such pages are not taken from the page cache while a query is present.
- A backend action rebuilds the whole index, for example after the search section of a new set changed.

## Capabilities

### New Capabilities
- `search-index`: what the server indexes (documents from pages, independent items and files, as the set's search section configures), when documents are sent and removed, the queue and its retries, and the engine adapters with their settings.
- `search-queries`: the public search query and its answer, and the rendering of results pages.

### Modified Capabilities
- `template-deployment`: the manifest may declare a search section, which is validated before activation like the menus.

## Impact

- New services for index documents, the queue and the engine adapters (Solr over HTTP, SQLite FTS5 through `node:sqlite`); a hook in the change-notifying repository next to the page cache.
- New public route for queries; the results page type in page delivery and the page cache.
- New settings: engine, its address and core or index name, queue retry limits, query limits.
- New backend API action to rebuild the index.
- The content database gets a queue table, and an FTS5 table when the built-in engine is used.
- A Solr configset with a schema for the documents (German and English analysis) for operators and CI; Docker Compose gets an optional Solr service for functional tests.
- No change for content sources: publishing stays as it is. Sets without a search section behave as before.
