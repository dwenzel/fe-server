# Tasks

## 1. Content model

- [x] 1.1 Accept, validate, store and deliver the optional `navigation` object of a page (title, hidden, position, section); document it in `spec/feServerAPI.yaml`; verify with unit tests for a valid object and each violation, and a functional test that writes and reads it back

## 2. Manifest

- [ ] 2.1 Accept and validate `menus` in the manifest (kind, start, depth, maxEntries, fromLevel, firstLevel, entries, fields, entryData; options of the other kind rejected) and report every problem; verify with unit tests for valid declarations and each violation

## 3. Rendering

- [ ] 3.1 Find the start page of a menu (root, path, section of the current page) and compute trees and breadcrumbs: order by position, leave out hidden pages and their subtree, limit the first level, breadcrumb from a level, title fallback, levels from `firstLevel`, active and current; verify with unit tests for each scenario in the delta specs
- [ ] 3.2 Apply `entryData`, `entries` to the first level and `fields` to every level, and hand the menus of a page to every template as shared data; an item rendered by id gets trees without marks and an empty breadcrumb; verify with unit tests three levels deep
- [ ] 3.3 Compute the menus once per rendered page in the router and pass them to the document renderer; verify with a functional test

## 4. Example set and documentation

- [ ] 4.1 Declare a main menu, a section menu and a breadcrumb in the example set and render them in its layout; describe menus and `navigation` in the README, including which menus are derived and that composed menus follow later; verify with a functional test that publishes pages on three levels, one hidden and one starting a section, and checks the markup

## 5. Integration

- [ ] 5.1 Run lint, unit tests and the functional tests against a running server; verify that all pass
