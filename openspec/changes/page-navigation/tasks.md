# Tasks

## 1. Content model

- [ ] 1.1 Accept, validate, store and deliver the optional `navigation` object of a page; document it in `spec/feServerAPI.yaml`; verify with unit tests for a valid object and each violation, and a functional test that writes and reads it back

## 2. Manifest

- [ ] 2.1 Accept and validate `menus` in the manifest (kind, start, depth, firstLevel, includeRoot, entries, fields) and report every problem; verify with unit tests for valid declarations and each violation

## 3. Rendering

- [ ] 3.1 Compute tree and breadcrumb menus for a page from the page tree: order by position, leave out hidden pages and their subtree, title fallback, levels from `firstLevel`, breadcrumb with or without the root, active and current; verify with unit tests for each scenario in the delta specs
- [ ] 3.2 Apply `entries` to the first level and `fields` to every level, and hand the menus of a page to every template as shared data; an item rendered by id gets trees without marks and an empty breadcrumb; verify with unit tests three levels deep
- [ ] 3.3 Compute the menus once per rendered page in the router and pass them to the document renderer; verify with a functional test

## 4. Example set and documentation

- [ ] 4.1 Declare a main menu and a breadcrumb in the example set and render them in its layout; describe menus and `navigation` in the README; verify with a functional test that publishes three levels of pages, one hidden, and checks the markup

## 5. Integration

- [ ] 5.1 Run lint, unit tests and the functional tests against a running server; verify that all pass
