# Tasks

## 1. Content model

- [ ] 1.1 Accept, validate, store and deliver `navigation.menus` (names, entries with `page` and an optional `title`, or `url` and `title`, optional `values`); document it in `spec/feServerAPI.yaml`; verify with unit tests for valid lists and each violation, and a functional test that writes and reads a list back

## 2. Manifest

- [ ] 2.1 Accept the kind `list` with `list`, `maxEntries`, `entries`, `fields` and `entryData`, reject options of the other kinds, and the field names `external` and the keys of `values` where they collide; verify with unit tests

## 3. Rendering

- [ ] 3.1 Find the nearest page at or above the current page that carries the list, resolve page references to title (the entry's own, else the page's) and path with `active` and `current`, list hidden pages, leave out references that cannot be resolved, add links and values; an item rendered by id gets the root's list; deliver a wrapped menu of any kind without entries as `null`; verify with unit tests for each scenario in the delta specs

## 4. Example set and documentation

- [ ] 4.1 Declare a footer list menu in the example set and render it in its layout; describe list menus and `navigation.menus` in the README; verify with a functional test that publishes a default footer on the root and another on a section page and checks the markup in and outside the section

## 5. Integration

- [ ] 5.1 Run lint, unit tests and the functional tests against a running server; verify that all pass
