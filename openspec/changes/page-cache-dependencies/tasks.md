# Tasks

## 1. Tags and recording

- [x] 1.1 Request-scoped recorder (`AsyncLocalStorage`) with tag helpers; unit tests that tags added inside a recording are collected and reads outside are not
- [x] 1.2 Recording wrapper for the repository reads (`getPage`, `getItem`, `slotsOf`, `childrenOf`, `resolvePath`, `selectItems`, `selectPages`, `getShared`) and for the page tree cache (menus by section, breadcrumb and list menu pages, address resolution); unit tests per read

## 2. Tags of writes

- [x] 2.1 The change notification passes method, arguments and, for page writes, the stored page before the write; the existing page cache and page tree cache listeners keep working; unit tests
- [x] 2.2 Classification of writes into tags (content, navigation, tree, independent items with old and new type, shared documents, clear, activation); unit tests for each case, including the page name used as menu title and a changed slug

## 3. Cache and backend

- [x] 3.1 Memory backend with tags: `set(key, entry, tags)`, `invalidate(tags)`, tag index kept on eviction; unit tests for invalidation, eviction and size accounting
- [x] 3.2 Write log replacing the generation counter: responses are not stored when a later write shares a tag or clears all; bounded log; unit tests for a dependent and an independent write during rendering
- [x] 3.3 Page cache middleware starts the recording for cacheable requests and stores entries with their tags; status reports entries removed per write; existing page cache tests pass

## 4. Verification

- [x] 4.1 Functional tests for the spec scenarios: republished page without navigation change keeps others cached (HIT), new menu title reaches the section, new independent item reaches selecting pages only, English `lang` change leaves German pages cached, tree change clears all, write during rendering of a dependent and an independent page
- [x] 4.2 Functional tests per template feature (items, page and item selections, tree menus, breadcrumb, list menus, shared data, protected emails, dates): a write the page depends on is visible on the next request
- [x] 4.3 Documentation of the page cache (operators: what a write clears; status fields) updated; all unit and functional tests, ESLint and `openspec validate --all --strict` pass

## Workflow follow-up

- Archive the change after the merge.
- In the test project: pin the release containing it and repeat the publishing-under-load scenario, comparing p95 in the batch windows with the earlier run; close #686.
