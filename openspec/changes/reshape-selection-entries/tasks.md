# Tasks

## 1. Value paths

- [x] 1.1 Move `setAt` from `page-tree-cache.js` to `value-paths.js` and export it; add a check that rejects the segments `__proto__`, `prototype` and `constructor`. Verify with unit tests in `tests/unit/services/templates/value-paths.test.js` (nested keys, existing objects kept, non-objects replaced, rejected segments) and that the page tree cache tests still pass.

## 2. Type definitions

- [x] 2.1 Check selection bindings in `type-registry.js` (`selections` object: property must be a selection of the type or its bases, `key`, `as` in `list`/`one`, `entryBase` and `entryData` paths `id|type|path|data…|metadata…`, dotted `entryData` keys) and inherit `selections` like `slots`. Verify with unit tests for each rejection scenario of "Bindings of selections in type definitions", a binding of an inherited selection property, and inheritance by a derived type.
- [x] 2.2 Accept `entryBase` for slots bound as list (path `data` or `data.…`), reject it for markup slots and other paths, and accept dotted `entryData` keys for slots. Verify with unit tests for both rejection scenarios of "Base of list slot entries" and the existing slot binding tests.
- [x] 2.3 Document `selections` and `entryBase` in `documentation/templates/types.md` (table of options, the teaser list example, the boundary: bindings move values, templates decide) and refer to it from `documentation/templates/selections.md`. Verify by reading both pages against the spec.

## 3. Rendering

- [x] 3.1 Shape selection entries in `tree-renderer.js`: key, form `list`/`one` (key left out when nothing is picked), base deep-copied, entry values set with `setAt`; unbound selections unchanged. Verify with unit tests for every scenario of "Key and form of a bound selection", "Shape of the entries of a bound selection" and "Nested keys of entry values", including that the picked page's data is unchanged.
- [x] 3.2 Apply `entryBase` and dotted `entryData` keys to list slot entries, markup set last. Verify with a unit test for "Contact cards from shared items" and one where the base holds the entry key.
- [x] 3.3 Functional test with a test set: a list type with a bound selection of pages rendering `records` through a template that does not know the entry shape, a teaser type with the form `one`, and a JSON request of the list item showing the unshaped selection. Verify by running it in isolation and in the full functional suite.
- [x] 3.4 CHANGELOG entry (Unreleased, added). Verify by reading.

## 4. Checks

- [x] 4.1 Run unit tests, lint, the functional suite twice and `npx @fission-ai/openspec validate --all --strict`; all pass.

## Workflow follow-up

- Archive the change after the PR is merged.
