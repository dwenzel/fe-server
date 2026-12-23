# Design

## Context

- Every content write passes through one repository wrapper (`notifyingChanges` in `src/services/storage/change-notifying-repository.js`), which today clears the page cache after `replacePage`, `removePage`, `replaceIndependentItem`, `removeIndependentItem`, the shared data writes and `clear`. It reports that something changed, not what.
- Content lives in SQLite through `node:sqlite` (Node 22.13 or later; the project runs Node 26). The bundled SQLite has FTS5 with the `unicode61` tokenizer, which folds case and, with `remove_diacritics`, accents; it has no German stemmer.
- Pages carry a locale, a `navigation.section` flag, an item tree in slots, and references to managed files (`assets` capability). Publication time windows are handled by the source, which writes and removes content; the server only sees writes and removals.
- The set manifest already declares menus and is validated before activation; a search section follows the same pattern.
- Public queries live under `/api/v1/` (`/api/v1/items`, `/api/v1/pages`); the page cache sits in front of page rendering.

## Goals / Non-Goals

**Goals:**
- Documents built from stored, structured content, configured by the set; no crawling.
- Publishing never depends on the engine.
- One adapter interface; Solr as the full engine, FTS5 as the minimal one.
- The engine is an internal service behind the server.

**Non-Goals:**
- Typo tolerance, synonyms, ranking tuning beyond the engine's defaults and the shipped Solr schema.
- A media center or other applications on top of the query (later, using the JSON query).
- Indexing shared data (header, footer, labels) and pages of types the set does not name.
- Text extraction in the server itself.
- Several engines at once, or several sets with different search sections.

## Decisions

### 1. Write notifications carry what changed
`notifyingChanges` passes the write method and its arguments (page id, item id, or `clear`) to its listeners. The page cache keeps ignoring the details; the indexer turns them into queue entries.
*Alternative:* diffing the content after each write. Rejected: costly, and the wrapper already knows.

### 2. A durable queue of document keys, not of documents
The queue table `search_queue` in the content database holds one row per document key (`page:<id>`, `item:<id>`, `file:<digest>`, or `all` for a rebuild) with the operation (`upsert`/`delete`), attempts and next attempt time. A new entry for the same key replaces the old one, so only the latest state is sent. The worker builds the document from the current content when it sends it, so a document never carries outdated data.
A write to a page queues that page; writes to an independent item queue the item and, when its type is indexed, nothing else (pages selecting it are not affected, as selections are not indexed text). A page move queues the page and its descendants, whose addresses changed; so does a change of what descendants take from a page (slug, root flag, locale, section start). `clear` queues `all`. Keys of file documents are queued by the worker when it sends a content document: the files that document lists now and listed when it was last sent (kept in `search_listed`).
With the memory repository the queue is kept in memory, as the content is.
*Alternative:* sending synchronously after the write. Rejected by the requirement that publishing never waits for the engine.

### 3. The worker
One background loop per process takes due entries in batches (default 50), builds documents, sends them through the adapter, and deletes the entries on success. On failure it increases the attempt count and sets the next attempt with exponential backoff (5 s doubling to a maximum of 10 min); entries are never dropped. The status route reports pending count, oldest entry and last error. The loop starts after the set is activated and stops with the server.

### 4. Building documents
- The search section maps fields by dotted path within the type's data (e.g. `title`, `teaser.text`) to the index fields `title`, `text`, `summary`, `date`, `image` or a named filter field. Several fields may fill `text`; they are joined. A path that passes a list applies to each entry. The section reads `{ results, filters, pages: { <type>: { fields, returned, files } }, items: { … } }`; a path is checked against the schemas of the type and its bases, and a level whose schemas declare no properties is open.
- A page document without a mapped title takes the page's `metadata.title`, then its name; without a mapped summary, its `metadata.description`.
- Rich text is reduced to visible text by stripping tags and decoding entities (the server already parses HTML for email protection; the same parser is reused), with block elements turned into spaces.
- A page document gathers the mapped fields of all items in its item tree whose types are named, depth first; embedded items are followed, references to independent items are not (they have their own documents).
- `section` is the id of the nearest ancestor (or the page itself) with `navigation.section`, or empty.
- `address` comes from the same path resolution delivery uses.
- File fields named for text produce `file:<digest>` documents that list the ids of content referring to them; the worker sends the file itself only when the adapter supports extraction.
- Content documents list the files found at their fields named for file text (their own and those of the items in a page's tree). A file document is built from the digest: the file store names the pages and items referring to it (`file_refs`), embedded items are traced to the page or independent item holding them, and only those whose documents list the file count; its locale and section are those they share, or null. Item documents have no locale, address or section, as items carry none.

### 5. Adapter interface
`upsert(documents)`, `remove(keys)`, `removeAllExcept(keys)` (for rebuilds), `extract(file, document)` when supported, `query(request)` returning hits, totals and facet counts, `features()` (stemming, extraction, facets, highlighting) and `health()`.
- **Solr:** JSON update and `/select` over HTTP with optional basic auth; documents keyed by `id`; locale-specific text fields (`text_de`, `text_en`, fallback `text_general`) chosen from the document locale; highlighting for snippets; facets for the filter fields; `/update/extract` (Tika) for files. A configset with the schema ships in `docker/solr/` and is documented for operators; the server checks the schema name (`fortlet-search-1`) at start and reports a mismatch in the status. Since Solr 9.11 extraction needs a separate Tika server (3.x; Tika 4 is not compatible with Solr 9.11), given by the property `fortlet.tika.url`. Stored values for hits use `hit_title` and `hit_date`, as Tika brings its own `title` and `date`; other unknown fields go to `ignored_*`. Filter values reach Solr as separate request parameters referenced by `{!term … v=$name}`, so they are never parsed.
- **Built-in (FTS5):** one FTS5 table `search_fts` (`unicode61 remove_diacritics 2`, prefix indexes 2 and 3) plus a plain table for the stored fields; prefix queries by appending `*` to the last term; `snippet()` for snippets; filters as SQL conditions; counts per filter value with `GROUP BY`. No extraction, no stemming.
*Alternative:* Meilisearch or OpenSearch first. Solr was chosen because it is common in TYPO3 hosting, handles German analysis and PDF extraction in one service, and the adapter interface keeps the others possible.

### 6. Queries
`GET /api/v1/search` validates the parameters (`q`, `locale`, `type`, `section`, filter fields declared in the set, `page`, `size`), then builds an adapter request; user input never becomes query syntax: the Solr adapter escapes the text for `edismax` with `q.op=AND` and passes filters as `fq` term queries (`{!term f=type}value`), the FTS5 adapter quotes each term. A timeout (default 2 s) and the engine's errors map to 503 without detail. Answers carry `Cache-Control: no-store`.

### 7. Results pages
The page renderer checks whether the page's type is the set's results type; if so and `q` is present, it runs the query with the page's locale and passes `search` (text, filters, hits, totals, paging with encoded links to the neighbouring pages, `problem` for a rejected query, `unavailable`) to the templates. It travels with the shared data of the render, so the shell and the item templates see it too; a set with a search section therefore cannot use `search` as the name of shared data or a menu. Parameters a results page does not know are ignored, and a locale in the address is overridden by the page's own. The page cache middleware skips requests for which the query string has `q` and the resolved page is of the results type; to keep the cache lookup cheap, it skips any request with a `q` parameter and lets rendering decide.

### 8. Rebuilds
The backend route `POST /api/v1/backend/search/rebuild` queues `all`. The worker handles `all` by queueing every indexable page, item and file key, sending them, and finally calling `removeAllExcept`. On activation the set's search section is fingerprinted; a different fingerprint than the one stored in the database queues `all`.

### 9. Settings
`SEARCH_ENGINE` (`off` default, `solr`, `sqlite`), `SEARCH_SOLR_URL` (with core), `SEARCH_SOLR_USER`/`SEARCH_SOLR_PASSWORD`, `SEARCH_TIMEOUT`, `SEARCH_MAX_QUERY_LENGTH` (default 200), `SEARCH_MAX_PAGE_SIZE` (default 50), `SEARCH_BATCH_SIZE`. Invalid values stop the start with the setting's name, as for the other settings.

## Risks / Trade-offs

- [Address changes of many pages after a move higher in the tree] → descendants are queued as keys and built lazily; the batch size bounds the load per round.
- [Index briefly behind the content] → accepted: the queue is usually empty within seconds; the status shows the backlog.
- [Large PDFs and Solr extraction time] → files are sent one per request, after page documents, with their own timeout; failures retry like other entries.
- [Results pages bypass the page cache] → only with a query; queries are fast in the engine, and the query limits bound the cost.
- [Schema drift between the shipped configset and an operator's Solr] → schema version check at start, reported in the status.
- [FTS5 lacks stemming] → documented as a minimal engine; the status lists missing features.
- [Search section errors in a set] → caught at validation before activation, like menus.

## Migration Plan

- Off by default: existing installations and sets without a search section are unaffected.
- To enable: deploy a set with a search section and a results page type, set `SEARCH_ENGINE` and its settings, start the server; the first activation queues a full rebuild.
- Rollback: set `SEARCH_ENGINE=off`; the queue table stays and is ignored.

## Open Questions

- Default boosting of `title` over `text` in the Solr schema (can be tuned in the configset later without changing the server).
- Whether hidden pages (`navigation.hidden`) should be searchable by default; the first version indexes them, as they are published and reachable.
