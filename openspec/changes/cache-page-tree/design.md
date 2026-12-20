# Design

## Context

`createPagesRouter` computes the shared values of a request in `sharedFor(page)`. If the active set declares menus, it calls `pagesMiddleware.listPages()`, which reads every page document (one query, `JSON.parse` of each full document), builds a `MenuTree` from them and calls `buildMenus(declarations, tree, currentId)`. Nothing is kept between requests.

Menus use only a small part of a page:
- `id`, `parent`, `slug` and `isRoot`, for the place in the tree and the path;
- `navigation`: title, hidden, position, section and menu lists;
- `metadata.title` and `name`, for the title fallback;
- the values the active set's `entryData` declarations name (`id`, `type`, `data.…`, `metadata.…`).

Page writes are serialised: single publications and removals, and each entry of a batch, run under one `WriteLock` created once in `src/server.js`. Activating a template set replaces the middleware, renderers and routers built in `buildActive`, but keeps the repository and the write lock. A write that started under the old set still completes through the old `PagesMiddleware`.

## Goals / Non-Goals

**Goals:**
- While no page changes, the menus of a request cost only the computation of the menus, independent of the number of stored pages.
- Menus never show a state older than the last page write completed before the request began.
- A small cache interface, so that another backend can be added without changing callers.
- Numbers before and after, from a benchmark that is part of the repository.

**Non-Goals:**
- A Redis or other shared backend. The interface leaves room for it; an implementation follows when several instances share one database.
- Caching rendered menus or rendered pages.
- Updating the tree in place on a write. Rebuilding is simpler and is measured first.
- Making the rebuild itself cheaper (dedicated columns for menu fields). It stays one read of all pages, as today.

## Decisions

### One cache for the server, outside the active set
The cache is created once in `src/server.js`, next to the write lock, and handed to every `PagesMiddleware` and pages router that `buildActive` creates. A write still running through the middleware of a replaced set therefore invalidates the same cache that the new set reads from.

Alternative considered: a cache per active set, cold after each activation. Rejected because a write completing on the old set after the new cache was filled would not reach it.

### Invalidate on every page write; rebuild only on read
`PagesMiddleware` invalidates the cache after it has stored or removed a page; batches go through the same code, so each entry invalidates. Invalidating only increments a generation number and costs nothing. The tree is rebuilt only when a request needs it, so a batch of a thousand pages without requests in between causes no rebuild at all, and one with requests in between causes at most one rebuild per request.

Alternative considered: invalidate once at the end of a batch. Rejected: pages published earlier in the batch are already delivered while the menus would still show the state before the batch.

### Generation number against stale rebuilds
The cache holds the tree, the generation it was built for and, while a rebuild runs, that rebuild with its generation.
- `invalidate()` increments the generation.
- `tree(valuePaths)` returns the stored tree if it was built for the current generation and the same value paths. Otherwise it joins a running rebuild only if that rebuild started at the current generation; else it starts a new one.
- A finished rebuild is stored only if the generation has not changed since it started. Requests that began before a later write still get its result, which is the state at their start.

So concurrent requests share one rebuild, and no request that began after a write gets a tree built before it. The read of all pages is one statement, a consistent snapshot in SQLite, so the rebuild does not need the write lock.

### The tree holds lean pages
A rebuild reads the pages as today and keeps per page only `id`, `parent`, `slug`, `isRoot`, `name`, `type`, `navigation`, `metadata.title` and the values at the value paths of the active set's `entryData` declarations, in their place in the page. `MenuTree` and `buildMenus` are unchanged and work on these lean pages, so the menus stay as they are and the existing tests keep covering them.

The value paths are part of the cache key: after a set with other `entryData` is activated, the first request rebuilds. Activation needs no separate invalidation.

### Interface
```js
class PageTreeCache {
  /** The tree for the current pages, holding the values at the given paths. */
  async tree(valuePaths) {}
  /** Marks the tree outdated; called after every page write. */
  invalidate() {}
}
```
`MemoryPageTreeCache(repository)` implements it in the server process. A later shared backend would most likely share the generation number (for example a Redis counter) and keep the tree itself in each process. Fetching and parsing a whole tree from a shared store per request would bring back much of the cost the cache removes.

### Benchmark in the repository
The scripts used for the numbers in the proposal move to `bench/menus.mjs` (tracked, run with `ddev exec -s node node bench/menus.mjs`). They measure per request: reading, building, computing the menus and rendering them with a template that lists all entries, on SQLite with 100 to 20,000 pages. They do so on a warm cache, on a cold cache, and during a synchronisation in which one process publishes pages while another renders pages. They also report the memory of the lean tree. The results before and after go into this design.

## Risks / Trade-offs

- [A cold cache still costs a full read: about 0.6 s at 20,000 pages] → It happens once after a write and only when a request follows. The synchronisation benchmark shows the cost under traffic. If it is too high, updating the tree in place per write is the next step, without changing the interface.
- [Memory: the tree stays in memory] → Lean pages of 20,000 pages are expected to take a few MB; the benchmark measures it.
- [A write that bypasses `PagesMiddleware` would leave the tree outdated] → All page writes go through it today: single requests, batches and the reset used by tests. The reset invalidates as well, and a test checks that menus follow a removal.
- [Several instances sharing one database would each keep their own tree without seeing the other's writes] → Today a target is one process with one SQLite file. A shared backend is the planned answer when that changes.
