# Proposal

## Why

Selections in the SQLite repository read the JSON of every candidate. At 20,000 pages, one typical teaser list (two page types, two categories, newest six) costs about 750 ms without a holding page and about 1,070 ms in a page with a locale, more than the nine menus of a page together (about 200 ms on a warm cache). Pages that hold such lists become slow as sites grow. The measurement and its breakdown are in the archived change `2026-12-21-page-lists`, design, section "Measurement".

## What Changes

- The SQLite repository stores the effective locale of each page (its own locale, or else the one of its nearest ancestor that has one). A selection by locale then compares a column with an index and no longer walks the language branch for each request.
- The SQLite repository keeps a table of the values of data properties that selections filter on without a plain kind, for example lists of categories. A property is added when a selection first filters on it. Filters on such properties then use this table and no longer read each candidate's JSON.
- Triggers in the database keep both up to date in the transaction of each write: when a page or item is written or removed, when a page moves or its locale changes, and, within the repository, when a page is stored after its children or removed above them.
- A selection over several types is ordered per type through an index on type, the ordered properties and id, then merged. The merge is limited to limit plus offset entries per type.
- Results stay the same: the same entries, in the same order, with the same total. The shared repository tests are extended to cover changes of the page tree after a page was stored.
- `bench/selections.mjs` remains the measurement. The design states a target for a typical teaser list and records the result.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `content-selections`: a new requirement makes explicit that page selections by locale follow later changes of the page tree (a page moved to another branch, a branch whose locale is set, changed or removed). This holds today because the locale is computed on each request; it becomes a stated guarantee because the locale is now stored.

## Impact

- `src/services/storage/sqlite-repository.js`: schema, triggers, migration on open, translation of selections.
- `tests/unit/services/storage/repository-contract.js` and the repository tests: new cases for tree changes, list filters and orderings over several types. Both repositories run them.
- `bench/selections.mjs`: unchanged as a measurement, possibly with an added case.
- Existing SQLite files are migrated once when opened: a column, triggers and tables are added and filled. No API, schema of content, or template changes. The memory repository is unchanged.
