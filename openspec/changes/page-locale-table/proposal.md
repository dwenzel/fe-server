# Proposal

## Why

The change `selection-speed` stores the effective locale of each page in a column of the page row, kept current by triggers. Selections became fast, but page writes in the SQLite repository became 2.3 to 2.8 times slower on the container's own disk (about +0.15 to 0.27 ms per page). Nearly all of it comes from the effective-locale triggers: they walk up the ancestors reading each one's locale from its JSON, and they write the page row a second time. See `openspec/changes/archive/2026-12-22-selection-speed/design.md`, risk "Write cost". Board task #662.

## What Changes

- The effective locale moves from the column `pages.effective_locale` into a small table `page_locales (id, parent, locale, effective_locale)` without the document, kept current by triggers on `pages` and on itself.
- The walk up reads only this small table. A write that changes neither the parent nor the page's own locale does not touch it.
- Selections by locale check this table with a correlated `EXISTS`.
- On open, existing files get the table, filled once, and lose the column `effective_locale`, its index and the triggers of version 1.
- Results, the API and the specs stay the same.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

None. Storage internals only; the requirement "Page selections follow changes of the page tree" in `content-selections` keeps holding and is covered by the shared repository tests.

## Impact

- `src/services/storage/sqlite-repository.js`: schema, triggers, migration on open, the locale condition of `selectPages`.
- `tests/unit/services/storage/sqlite-repository.test.js`: migration from the column, writers that do not know the table.
- `bench/selections.mjs` measures as before.
