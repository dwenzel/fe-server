# Design

## Context

- `PageCache` (`src/services/cache/page-cache.js`) keys entries by format and path, clears everything on every write through `notifyingChanges`, and protects against storing stale renders with a global generation counter raised on each clear.
- Rendering reads content through the repository (`getPage`, `getItem`, `slotsOf`, `childrenOf`, `resolvePath`, `selectItems`, `selectPages`, `getShared`) and the page tree cache used by menus, breadcrumbs and addresses.
- Almost every page shows a section tree menu and a breadcrumb, so "depends on the tree" alone would make every write clear everything again. Most republished pages keep their navigation and place; those writes need not reach the menus.
- Writes are `replacePage`, `removePage`, `replaceIndependentItem`, `removeIndependentItem`, `putShared`, `removeShared`, `clear`, and set activation.

## Goals / Non-Goals

**Goals:**
- A republished page without navigation or tree changes removes only itself and the pages that show it.
- No outdated page is ever served (unchanged rule).
- One mechanism for every backend; the memory backend first.

**Non-Goals:**
- Fine-grained invalidation for tree changes (create, remove, move, address segment): they clear everything, as addresses and menus can change anywhere. They are rare compared with content updates.
- Re-rendering in the background after a write.
- Dependencies of static files or endpoint answers (not in the page cache).

## Decisions

### 1. Dependency tags
A cached entry carries a set of tags; a write produces a set of tags to invalidate; every entry with a common tag is removed. Tags:
- `page:<id>`: content of a page (read by `getPage`, by its item tree, or shown by id in a teaser, a page selection hit or a list menu entry).
- `item:<id>`: an independent item read by id.
- `items:<type>` / `pages:<type>`: a selection that can pick items or pages of that type (all types of the selection; a selection without a type filter tags `items:*`/`pages:*`).
- `nav:<id>`: a tree menu that lists the children of that page; `navpage:<id>`: a breadcrumb or list menu entry showing that page, or a page on the line from the root to the rendered page (its section and active flags come from there).
  *Revised during implementation:* tags per section (`nav:<sectionId>`) miss nested sections: a tree menu starting at a section also lists pages of a section inside it, whose own section differs. Tagging the lists of children is exact and covers that.
- `shared:<name>:<locale>`: a shared document.
- `tree`: anything that resolved an address or the tree's shape; every rendered page carries it, since it resolved its own path.

### 2. Recording at render
A request-scoped recorder (`AsyncLocalStorage`) is started by the page cache middleware for cacheable requests. A recording wrapper around the repository and the page tree cache adds tags for each read, so templates, helpers, selections and menus need no changes. Reads outside a recording (backend API, publishing) are untouched. The recorded tags are stored with the entry.
*Alternative:* explicit dependency declarations in the renderer. Rejected: easy to miss a read path, and helpers read through the same repository anyway.

### 3. Tags of a write
The change notification gets the method, its arguments and, for page writes, the stored page before the write (read inside the write lock):
- `replacePage` of an existing page: compare before and after.
  - parent, slug, root flag or locale changed → `tree` (clears all). The locale is part of the tree, as the pages below inherit it (their shared documents and locale selections).
  - anything menus show changed (the page reduced to what the page tree keeps: `navigation`, `name`, `metadata.title`, `type` and the values the set's menus put into their entries) → as below, plus `navpage:<id>` and `nav:<parent>`.
  - otherwise → `page:<id>`, `pages:<type before>`, `pages:<type after>` and `pages:*` (lists showing it).
- `replacePage` of a new page, `removePage` → `tree`.
- `replaceIndependentItem`/`removeIndependentItem` → `item:<id>`, `items:<type>`, `items:*` (and the old type if it changed; the change carries the item as stored before, like a page).
- `putShared`/`removeShared` → `shared:<name>:<locale>`.
- `clear` and set activation → everything.
`tree` matches every entry, so it is handled as a full clear.

### 4. No stale stores
The global generation counter becomes a write log: each write gets a sequence number and its tags; a request notes the sequence when it starts. Before storing, the cache checks the log entries after the request's start: if one is a full clear or shares a tag with the recorded tags, the response is not stored. The log keeps entries back to the oldest request in flight (bounded, e.g. 10,000 entries; if it overflows, store nothing for older requests).

### 5. Backend interface
`set(key, entry, tags)`, `get(key)`, `invalidate(tags)`, `clear()`. The memory backend keeps a map from tag to keys, updated on set, eviction (least recently used) and invalidate; `invalidate` takes the union and deletes each key once. The size accounting includes the tag index roughly (tag strings per entry).

### 6. Observability
The cache status (and debug log per write) reports how many entries a write removed and why (full clear or tags), so the effect can be checked in the test project and in the load test. `PageCache.status()` returns the figures; exposing them over HTTP is left to the backend status (a separate task), so the debug log is the way to read them for now.

## Risks / Trade-offs

- [A read path not recorded → an outdated page served] → recording wraps the repository and the page tree cache, the only content sources of rendering; tests cover each template feature (items, selections, menus, breadcrumbs, list menus, shared data, protected emails, dates) with a write that must remove the page.
- [Page name used as menu title] → the comparison treats every field menus can show as navigation; if in doubt, a field change counts as navigation (removes more, never less).
- [Selections without type filter] → tagged `items:*`/`pages:*`, removed by any item or page content write of any type; correct, less effective.
- [Many tags per page (large lists)] → tags are short strings in a set; measured on the test project's largest list pages.
- [Tree changes still clear all] → accepted; measured again in the load test's publishing scenario, where republished pages keep their place.

## Migration Plan

- No settings change; behaviour is the same except that fewer entries are removed. Rollback by reverting.
- After the merge: pin in the test project and repeat the publishing-under-load scenario to compare with the earlier figures.
