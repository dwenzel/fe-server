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

### Shared data is a named document, optionally per locale
Navigation, footer and labels appear on every page. Publishing them with each page would mean republishing the site for one menu change. The names are declared by the template set's manifest, so the frontend decides which shared documents exist.

### Target name as a guard
The key already separates instances. The name guards against a source whose configuration pairs the address of one target with the content meant for another.

### Fingerprint computed by the server
The server hashes the canonical form of what it stored. A source that wants to skip unchanged pages compares fingerprints it remembered from earlier responses; it does not have to reproduce the hashing.

### Storage behind a repository interface, file-based first
Pages, items and shared data are read and written through one interface. The first implementation writes one JSON document per page (with its items) and per shared document, replacing files atomically by rename, and keeps an in-memory index for path resolution. This needs no service besides the server and is enough for the proof of concept.

Relation to `feature/persistence`: the direction is the same, a repository between middleware and storage with asynchronous calls. The interface there is generic record access per collection. What this change needs is narrower and different in kind: replace a page together with its item tree in one step, read a tree, resolve a path, and hold shared documents. Its database adapters would have to be extended for that and tested for the first time, against three database products.

Proposed: take over the approach and what fits (asynchronous middleware, repository classes, the memory adapter and its tests), define the interface by the operations named above, and leave the database adapters on their branch until there is a deployment that needs one.

## Risks / Trade-offs

- [File storage does not support several instances serving one target] → Accepted for the proof of concept; the repository interface allows a database later.
- [Replacing a page's whole item tree changes item ids if the source does not derive them deterministically] → Stated in `define-content-model/design.md`.
- [The status endpoint lists pages only] → It is extended to independent items in the same form, since they are published separately.
- [Large batches as one request body] → The body size limit is made configurable and the response is produced per entry; chunking is the source's choice.

## Open Questions

- Whether the proposal for `feature/persistence` above is accepted, or the database adapters are to be brought along now.
