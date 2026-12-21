# Tasks

## 1. Several types per selection

- [x] 1.1 Accept `type` as a string or a non-empty list of unique strings in the selection schema. Make `typesOf` take the union of the types with their derived types, and make `checkSelection` name each undefined type. Verify with unit tests in `tests/unit/services/content/selections.test.js`: a list of two types picks both in one ordering; an undefined type in a list gives 400 with its name; an empty list is a violation.
- [x] 1.2 Accept `type=a,b` in the public query (`src/routers/queryRouter.js`), answering 404 for any undefined type. Update the OpenAPI description. Verify with unit tests of `selectionFromQuery` and a functional query test of two page types.

## 2. Holding page and locale in page selections

- [x] 2.1 Pass a holder `{ id, locale }` from `ContentDelivery.page()` through slots and items to `SelectionResolver.resolve(selection, holder)`, with no holder for an item delivered by id. Verify with unit tests of `ContentDelivery` using a resolver spy: a selection in the page and one in a nested item receive the page's id and effective locale; an item by id receives none.
- [x] 2.2 Implement `exclude` and `locale` in `selectPages` of the memory repository, before counting and limiting. Verify with unit tests: the holding page is not picked and not counted; only pages of the effective locale are picked, including inherited locales; a holder without locale does not restrict.
- [x] 2.3 Same in the SQLite repository:
  - add the virtual generated column `locale` with its index when missing;
  - restrict by the recursive query over the language branch.

  Verify with the shared repository tests run against both repositories, and with a test that opens a database created without the column.
- [x] 2.4 Accept `locale` in the public query of pages, canonicalise it, and answer 400 for a malformed one. Verify with unit tests and a functional query test with two language branches.
- [x] 2.5 Rewrite the functional tests for "Page containing the selection" and add "Pages of the same language", using a page selection type in the example set if none fits. Verify with `npm run test:functional` (twice).

## 3. Helpers

- [x] 3.1 Add the configuration `TIME_ZONE` (default `UTC`, rejected at start if Intl does not know it). Verify with a unit test of the configuration.
- [x] 3.2 Put the page's effective locale into the Handlebars data frame as `@locale` for page and item renders. Verify with a unit test of the set renderer: a nested partial sees `@locale`.
- [x] 3.3 Add `formatDate` with the pattern subset from the design: calendar days without a zone shift, date-times in `TIME_ZONE`, locale from the hash or `@locale`, empty output for invalid values, unsupported letters literal and logged once. Verify with unit tests for each scenario of "Date formatting in templates", including `de-DE` and `en-US` names and a quoted literal.
- [x] 3.4 Add `sameDate` (year, month, day in `TIME_ZONE`). Verify with unit tests: same month, across a year boundary, a date-time near midnight in `Europe/Berlin`, an invalid value.
- [x] 3.5 Give `truncate` the optional suffix with the word boundary rule. Verify with unit tests for each scenario of "Shortening text in templates" and an unchanged result without a suffix.
- [x] 3.6 Use the helpers in the example set (a list entry with a formatted date and a shortened text). Verify with a functional rendering test.

## 4. Documentation and checks

- [x] 4.1 Document in the README:
  - type lists, `locale` and the holding page rule in the sections on selections and the query;
  - the helpers with the supported pattern letters;
  - `TIME_ZONE`.

  Verify by reading the README sections against the specs.
- [x] 4.2 Measure a page selection with locale on 20,000 pages (extend `bench/menus.mjs` or add a script in `bench/`), and record the result in the design. Verify that the per-request cost of one list stays below that of the menus measured in cache-page-tree. Result: the target is missed (1,089 ms against 201.5 ms); recorded in the design. The user decided to finish this change and to address the speed in a separate change.
- [x] 4.3 Run all tests and the checks: unit, lint, functional twice, `openspec validate --all --strict`.

## Workflow follow-up

- After the merge: in fe-server-dena, the teaser list type, the page types per kind and the date patterns in `lang` (board #651). In fortlet-dena-mapping and the publisher, the page data (raw dates, categories) and the list mapping.
