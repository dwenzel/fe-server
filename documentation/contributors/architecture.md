# Architecture

The server is an Express application in one process. It keeps content in an SQLite file and caches in memory. What it is meant to do is specified in `openspec/specs/`; this page describes how the parts work together.

## A request

`src/server.js` mounts the parts in this order. The first one that applies answers:

1. activation of the template set (`/api/v1/backend/template-set`);
2. upload of files (`/api/v1/backend/files`);
3. static files of the active set, under its public path;
4. file redirects;
5. endpoints of other systems (`/endpoints/`);
6. delivery of uploaded files (`/files/`);
7. the API (`/api/v1`);
8. the page cache;
9. pages by path, and the public pages and items by id.

## The active set

Everything that depends on the template set is built together by `buildActive()`: the type registry, the content store, the middleware, the renderers and the routers for static files, API and pages. Activation builds a second one and replaces the first in a single assignment. A request is handled by the routers that were active when it arrived, so no response mixes two sets.

The database, the file store, the write lock, the page cache and the page tree cache outlive an activation.

## Parts

| Path | Task |
|---|---|
| `src/config/` | reads and checks the settings |
| `src/routers/` | routes |
| `src/middleware/` | handling of API requests: validation, pages, items, batches, shared data, target, key, page cache |
| `src/services/types/` | type registry: loads type definitions and validates data (Ajv) |
| `src/services/content/` | content store, delivery, selections, locales, shared data, fingerprints |
| `src/services/storage/` | repositories and the write lock |
| `src/services/templates/` | template sets, engines, rendering, helpers, menus, email protection |
| `src/services/cache/` | page cache, its memory backend, the recording of what a page reads (dependencies) and the tags of a write |
| `src/services/endpoints/` | endpoints of other systems |
| `src/services/files/` | store of uploaded files, references to them in documents |
| `src/services/search/` | full text search: search section, documents, queue, worker, engines (built-in SQLite FTS5, Solr), results pages |

## Writing

1. The middleware checks the key and the target.
2. The write runs under the **write lock**, so that validation and change form one step and writes do not overlap.
3. The page or item is validated completely: structure, type, data, slots, references, uploaded files. `ContentStore` turns the slots into a plan of what is to be stored.
4. The repository applies the plan in one transaction, together with the time and fingerprint of the publication.
5. The page cache removes the pages that depend on the write. `notifyingChanges()` wraps the repository, so that every write does this, whichever way it came; it passes the method, its arguments and the page or item as stored before. `tagsOfChange()` turns that into tags: the page and the selections of its type (a selection that lists ids depends on those ids only), its menus for a change of its navigation, the item and the selections of its type, the shared document; a change of the tree removes everything. A write of a page also invalidates the page tree used for menus.
6. With search on, `SearchIndexer` puts the keys of the search documents the write may change into the search queue (table `search_queue`) right after the write, and returns. It never calls the engine.

### Search

`SearchService` holds the parts and follows the active set. `SearchWorker` takes due queue entries in batches, has `DocumentBuilder` build the documents from the content as it is then, and sends them through the engine adapter (`SearchEngine`: `SqliteSearchEngine` or `SolrSearchEngine`). A failed entry stays with a growing retry delay. The files a document listed when it was last sent are kept in `search_listed`, so the documents of files are updated when a page stops listing them. The fingerprint of the search section and engine is kept in `search_state`; a change queues the rebuild entry `all`.

Queries go through `SearchService.query()`: the public route (`searchRouter.js`) and results pages (`results-page.js`) check the parameters the same way, and the adapters turn them into the engine's query with the user's text quoted, never as engine syntax.

A batch orders its entries and sends each through the same steps as a single request.

## Storage

`ContentRepository` defines the operations on stored content. `SqliteRepository` implements them for the server with Node's `node:sqlite`; `MemoryRepository` is used by unit tests. Its methods are asynchronous, so that a database that answers asynchronously could take its place. `node:sqlite` itself is synchronous: each query blocks the process while it runs.

### Files

`FileStore` streams an upload to a temporary file while it computes the digest, and moves it into place if the digest matches. The table `files` holds type, size and times.

The table `file_refs` records which document refers to which file. Triggers on the tables of pages, items and shared documents keep it current. They call the SQL function `file_digests`, which `SqliteRepository` registers when it opens the database and which applies the same rule as the check on writing (`file-references.js`). `sweep()` removes files without references after the retention period.

## Delivering a page

1. The path is resolved from the root page, slug by slug.
2. `ContentDelivery` assembles the item tree: it replaces references by their items and resolves selections.
3. For JSON, this is the answer.
4. For HTML, `TreeRenderer` renders the tree from the leaves up. The type definition of each page or item names its template and says how the rendered children reach it.
5. `DocumentRenderer` puts the result into the shell of the set and protects email links, if the set asks for it.

Menus and shared documents are added to the context of every template. Menus are computed per page from the page tree, which is kept between requests until a page is written.

For a request the page cache may keep, the middleware starts a recording (`AsyncLocalStorage`, `src/services/cache/dependencies.js`). `recordingReads()` wraps the repository and `recordingPageTreeCache()` the page tree, so every read adds tags to it, such as `page:<id>`, `items:<type>`, `nav:<id>` (a menu lists the children of that page) or `shared:<name>:<locale>`; templates and helpers need nothing of this. The page is kept with these tags. A write log in `PageCache` keeps a page out of the cache that was rendered while a write it depends on happened.

This path applies to Handlebars sets. `TemplateRenderer` with its adapters renders sets in Pug and Mustache, and for all languages the lists of pages and items and the error pages.

### Template engines

`src/services/templates/engines.js` is the one place where the template languages are listed: their file extensions, the package an optional engine needs with its supported major version, and how a template is compiled for validation. Handlebars is imported; Pug and Mustache are loaded with `require` when a set in that language is validated, first from the server's own packages (development and tests have them as development dependencies), then from the directory `engines/` of the installation. A set's directory is never searched. A loaded engine is kept; a failed load is not, so an engine installed later is found by the next activation. `validateTemplateSet()` reports a missing engine as a problem and still runs the other checks, and `TemplateRenderer` gives the adapters the library from the registry.

A later step could turn each engine into a package of its own with a versioned engine interface (for example `fortlet-engine-pug`), which would also allow engines from third parties. The registry is the shape such packages would implement; it waits until there is a need.
