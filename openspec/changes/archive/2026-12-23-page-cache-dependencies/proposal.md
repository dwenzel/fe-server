# Proposal

## Why

Every content write empties the whole page cache. In the load tests (page mix at 100 requests per second, a batch of 50 republished pages every two minutes), each batch raised the 95th percentile from about 2 ms to about 26 ms, and it stayed at about 5 ms for a minute while the cache filled again. Most writes change a few pages; the others could stay cached.

## What Changes

- While a page is rendered, the system records what its output depends on: the page itself and its items, items and pages it shows by id, the types its selections pick, the menus it shows (by section and by the pages listed), the shared documents it uses, and the page tree when it resolves addresses.
- A write removes only the cached pages that depend on what it changed:
  - a change of a page's content: the page and the pages that show it;
  - a change of its navigation (menu title, position, hidden): additionally the pages whose menus show it;
  - a change of the tree (a page created, removed or moved, or a changed address segment): all pages, as addresses may change everywhere;
  - an independent item: the pages that show it by id and the pages whose selections can pick its type;
  - a shared document: the pages that use it;
  - activating a template set: all pages, as before.
- The rule that the cache never serves content that differs from what rendering would deliver stays: affected pages are removed before the write is answered, and a page rendered during a write it depends on is not stored.

## Capabilities

### New Capabilities
<!-- none -->

### Modified Capabilities
- `page-cache`: writes remove only the affected pages instead of clearing the whole cache; the rule for responses rendered during a write applies to the affected pages.

## Impact

- Rendering records dependencies per request (`src/services/content`, menus, selections, shared data, path resolution).
- The change notification passes what a write changed, including the page before and after, so navigation and tree changes can be told apart (`change-notifying-repository.js`).
- The page cache and its memory backend keep dependencies per entry and an index from dependency to entries (`src/services/cache`).
- The status of the page cache reports entries and dependencies; tests for each kind of write.
- No change to the API, the settings or the content sources.
