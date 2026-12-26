# Tasks

## 1. Page property

- [x] 1.1 Validate `translationOf` in `src/middleware/pages.js` (page id form, not the page's own id; the named page need not exist), store and deliver it; add it to the OpenAPI document and to the pages documentation. Verify with unit tests in `tests/unit/middleware/pages.test.js` and a functional test that writes and reads it.

## 2. Groups in the page tree cache

- [x] 2.1 Keep `translationOf` and `locale` per page in the page tree cache and maintain an index original id → translation ids across load, publication, republication, batch and removal. Verify with unit tests of `page-tree-cache` for each of these changes.

## 3. Menu kind languages

- [x] 3.1 Add the kind `languages` to `src/services/templates/menus.js`: declaration check (no start, depth, maxEntries, list), entries with title, path, locale and current mark, field renaming and further values, order by `LOCALES` else locale name. Verify with unit tests in `tests/unit/services/templates/menus.test.js` for the scenarios of the spec and a manifest validation test for options of other kinds.
- [x] 3.2 Document the kind in `documentation/templates/menus.md` with a YAML or JSON manifest example and a Handlebars switch with `hreflang` links; add a languages menu and a switch to the example set. Verify with a functional test that renders a German and an English page of one group and finds both links.

## 4. Page cache

- [x] 4.1 Emit and attach group tags in `src/services/cache/change-tags.js` for pages rendered with a languages menu and for republications that change a page's `translationOf` (new pages, removals, path and locale changes already clear the whole cache). Verify with functional tests: republishing a stored page as a translation removes the cached original while a page of another group stays cached; moving a page to another group removes the cached pages of both groups; a new translation reaches the cached original.

## 5. Release notes and checks

- [x] 5.1 CHANGELOG (Unreleased: Added). Verify: unit tests, lint, functional tests and `openspec validate --all --strict` pass.

## Workflow follow-up

- After the merge: archive on main; brief the publisher session to send `translationOf` for translations (fortlet-publisher change); the test project's set gets the switch; republish the English pages.
