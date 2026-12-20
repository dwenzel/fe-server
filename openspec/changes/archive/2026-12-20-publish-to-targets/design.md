# Design

## Context

See `proposal.md`. The server stores pages and items in two in-memory maps.

The branch `feature/persistence` holds earlier, unfinished work on a persistence layer: one commit on top of `develop`, about 6200 added lines. It introduces a generic adapter interface (create, read, update, delete, find and transaction hooks per collection) with implementations for memory, MongoDB, MySQL and PostgreSQL, repository classes for pages and items, middleware converted to asynchronous calls, and a compatibility layer that lets routers work with either a repository or the old maps. Its unit tests pass. The three database adapters have no tests, the functional tests have not been run against it, and it has lint errors.

## Goals / Non-Goals

**Goals:**
- One request that makes a page deliverable, with nothing left to fetch.
- Safe repetition: a source can resend anything at any time.
- Support for both an editor's "publish this page" and a scheduled synchronisation.

**Non-Goals:**
- The CMS extension itself. This change defines what it talks to.
- Versioning, scheduling or rollback of content on the target.
- Several targets served by one instance. One instance is one target; a source holds a list of targets with address and key.

## Decisions

### The page with its embedded items is one unit, an independent item another
An editor thinks in pages, and a page is the smallest thing that can be delivered on its own. Replacing the whole tree makes removal of embedded items implicit, so a source does not have to track deletions inside a page. Content that is published on its own, such as a news entry, is a unit by itself; see `define-content-model/design.md`.

Alternative considered: publish items individually and let the source send deletions. Rejected because a lost deletion leaves stale content with no way to notice.

### Batches are atomic per entry, not as a whole
A nightly synchronisation of several thousand pages should not fail because one page has invalid data. The per-entry report tells the source what to fix.

Alternative considered: all-or-nothing batches. Useful for a coordinated launch, but it can be added later as an option without changing the default.

- A batch is `POST /api/v1/backend/batch` with `{ "entries": [...] }`; an entry is `{ "action": "publish" | "remove", "page" | "item": document or id }`. Each entry runs through the same validation and handler as its single request and holds the write lock only for itself. The answer lists every entry in the order sent with `created`, `replaced`, `removed` or `rejected`, and for a rejected one the status, error and violations the single request would have answered.
- Order within a batch: published items, each after the items it refers to; published pages, each after its parent; removed pages, deepest first by the stored tree; removed items. The child of a page rejected in the same batch is rejected with that reason.
- What sends a batch does not matter to the server: an initial or full synchronisation, a scheduled run, a command, a page with its subtree, republishing the pages a template set change made incompatible, unpublishing a branch, or publications and removals at their start and end times. A source that splits a publication into several batches sends parent pages in the same or an earlier batch; the server orders entries only within one batch.
- The request body limit is configurable (`BODY_LIMIT`, default 10 MB); a larger body is answered with 413 before anything is applied.

### Shared data is a named document, optionally per locale
Navigation, footer and labels appear on every page. Publishing them with each page would mean republishing the site for one menu change. The names are declared by the template set's manifest, so the frontend decides which shared documents exist.

- A shared document is a JSON object, published with `PUT /api/v1/backend/shared/{name}`, read with `GET` and removed with `DELETE` on the same path; `GET /api/v1/backend/shared` lists what is stored as name and locale. The query parameter `locale` addresses the document of one locale; without it, the document applies to every locale.
- A document can only be published under a name the active set lists in `shared`, so that a typing error in the source does not go unnoticed. Reading and removing work for every stored name, also after another set was activated.
- A locale is checked and stored in its canonical spelling, as for pages.
- A page receives, for each name, the document of its effective locale, else the document without locale, else an empty object. An item rendered by its id has no locale and receives the documents without locale.
- Menus are shared data as well. A manifest that uses one name for a menu and for shared data is rejected.
- Documents are not merged: a page gets the whole document of its locale or the whole document without locale. Interface labels may later come from two sides, those of the frontend's own components from the template set and the others from the source, which would need a merge of a set's defaults, the document without locale and the document of the locale. That is left to a later change; nothing in the stored form prevents it.

### Target name as a guard
The key already separates instances. The name guards against a source whose configuration pairs the address of one target with the content meant for another.

- The name is configured as `TARGET_NAME` and reported on the version endpoint. A write states its target in the request header `X-Target`, the same way for single publications, removals, batches and shared data, so the documents themselves stay free of it.
- A server without a name refuses every write that states a target: a forgotten configuration must not accept content meant for a named target. A write without the header is processed.
- The guard runs before the backend routes and only for requests with a valid key, so a client that may not write learns nothing from it.

### Fingerprint computed by the server
The server hashes the canonical form of what it stored. A source that wants to skip unchanged pages compares fingerprints it remembered from earlier responses; it does not have to reproduce the hashing.

- The canonical form is the published document (a page with its slots and embedded items, or an independent item) as JSON with object keys sorted at every depth; the fingerprint is `sha256:<hex>`. It is answered on publishing and per entry of a batch.
- Time and fingerprint are kept in a table of their own, written in the transaction of the publication and removed with the page or item. Content stored before has no record and is listed with null, so an existing database needs no migration.

### Storage behind a repository interface, SQLite first
Pages, items and shared data are read and written through one repository interface with asynchronous calls. It is defined by the operations this change and `define-content-model` need:
- replace a page together with its item tree in one transaction,
- replace or remove an independent item,
- read a page with its item tree,
- resolve a path,
- resolve a selection,
- read, write and remove shared documents,
- list the publication status.

The first implementation uses the built-in `node:sqlite` module, available without a flag from Node 22.13. A target has one database file. Documents are stored as JSON, with indexes on path, type and the properties selections filter and order by. It needs no service besides the server.

Content is read from the database per request. SQLite's page cache and the operating system's file cache keep frequently read content in memory without the whole site having to fit into it.

Selections reach the repository in the engine-neutral form defined by `define-content-model`, and each implementation translates them into its own query. No SQL leaves the implementation, so supporting another engine means adding an implementation, not changing callers. One test suite runs against every implementation.

A data property may hold a list, and values of different kinds compare by fixed rules, so a general translation has to look at each candidate and cannot use an index. The type definitions narrow this: for each property a selection filters or orders by, the resolver passes along the kind of plain value (string, number or boolean) where every picked type declares the same one. For such a property the SQLite implementation compares the value directly, and creates an index on type and that property when a selection first uses it. The kinds are a hint: the shared tests check that a selection gives the same result with and without them.

Alternatives considered:
- JSON files with all content held in memory. Rejected because the content of a large site with several thousand pages and many independent items cannot be assumed to fit into memory.
- JSON files with a cache of limited size and an index of our own for paths and selection properties. Rejected because filtering, ordering and paging over that index would be a query engine of our own, which a database already provides.

### Taking over from `feature/persistence`
The branch `feature/persistence` points the same way: a repository between middleware and storage, with asynchronous calls. Its interface is generic record access per collection, which does not cover page trees and selections.

Decided on 2026-12-19:
- Taken over: the asynchronous middleware, the repository classes and the tests that still apply. An in-memory SQLite database may replace the separate memory adapter in tests.
- Left on the branch: the MongoDB, MySQL and PostgreSQL adapters, until a deployment needs one of them. There is no preference for a database product yet.

Found during implementation (task 1.1): the branch predates the content model, and its middleware, repository and tests are written for flat page and item records. None of it could be taken over unchanged. The repository interface (`src/services/storage/content-repository.js`) was written anew from the operations above; the asynchronous middleware follows the same idea as the branch.

### Measurable against TYPO3
It must be possible to run meaningful performance and load tests that compare fe-server with TYPO3 delivering the same content. The storage design keeps the cost of a request explainable: a delivery is a small number of indexed queries, and a batch is applied in one short transaction per entry, so a request waits at most for the entry being written. Measurements report a cold start and a warm cache separately, as for TYPO3 with an empty and a filled page cache. The tests themselves, with their content set, scenarios and metrics, are a separate change.

## Risks / Trade-offs

- [One SQLite file per instance does not support several instances serving one target] → Accepted for the proof of concept; the repository interface allows a database server later.
- [`node:sqlite` is experimental in Node 22 and a release candidate in Node 24, so details of its API may still change] → Its use is confined to the SQLite implementation, and the test matrix covers both versions.
- [`node:sqlite` calls are synchronous and hold up other requests while they run] → Indexed queries take well under a millisecond; the load tests show whether this becomes a limit. The asynchronous interface allows moving queries to a worker thread without changing callers.
- [Replacing a page's whole item tree changes item ids if the source does not derive them deterministically] → Stated in `define-content-model/design.md`.
- [The status endpoint lists pages only] → It is extended to independent items in the same form, since they are published separately.
- [The kinds of plain value assume that stored content matches the deployed type definitions; content stored before a type definition changed a property's kind may be missed by a selection] → Content is validated on every write; after such a change the source republishes the affected content.
- [An index is created during the first selection that uses its property, which takes longer on a large target] → It happens once per property and database file; the load tests measure warm and cold starts separately.
- [Large batches as one request body] → The body size limit is made configurable and the response is produced per entry; chunking is the source's choice.

## Open Questions

- Whether type definitions should declare indexed properties explicitly, so that indexes exist before the first selection. Can be decided after the load tests; it does not change the repository interface.
