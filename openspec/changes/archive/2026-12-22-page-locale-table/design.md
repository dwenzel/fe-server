# Design

## Context

See proposal.md for the motivation. After `selection-speed`, the effective locale is the stored column `pages.effective_locale` with an index on (effective_locale, type) and four triggers (`pages_effective_locale_*_v1`). The column sits after the large `doc` column, so reading it, and reading the virtual own-locale column `locale`, means reading past the document. The trigger also rewrites the page row.

### Measurement before the change

A probe on the container's own disk (not the bind mount, which inflates every extra page written), 5,000 pages from `bench/selections.mjs`, writing each page once (insert) and then again (replace), three rounds, ms per page:

| Variant | insert | replace |
|---|---|---|
| before `selection-speed` | 0.15 | 0.12 |
| current main (column) | 0.42 to 0.48 | 0.26 to 0.35 |
| side table | 0.38 to 0.44 | 0.13 to 0.15 |
| side table, insert trigger guarded | 0.30 to 0.36 | 0.13 to 0.14 |

Insert with the side table, broken down: about +0.10 for writing the side row (a table and two indexes), +0.05 for the walk, and +0.10 for checking pages stored before their parent with a recursive query on every insert, which a `WHEN EXISTS` guard removes.

Selection with holder and locale at 20,000 pages: current main count 36.4 ms and rows 4.0 ms; side table with `EXISTS` 31.2 and 7.5 ms; side table with `IN` 61.7 and 38.8 ms.

## Goals / Non-Goals

**Goals:**
- Replace of a page close to the cost before `selection-speed`; insert cheaper than now.
- Selections no slower than now (within noise).
- Same results, including cycles of parents, pages stored before their parent and removed ancestors.
- Correct derived data for any writer and after a rollback.

**Non-Goals:**
- The value-table triggers (negligible on the container's disk) and `below` (board task #663).

## Decisions

### 1. A side table instead of a column

`page_locales (id TEXT PRIMARY KEY, parent TEXT, locale TEXT, effective_locale TEXT)`, without rowid, with indexes on (parent, locale) and (effective_locale). Its rows are small, so the walk up and the walk down read only indexes and short rows, and maintaining it does not rewrite the page.

Alternative: the repository supplies the value in its own upsert and the triggers only correct it. That avoids the second write of the row but not the walk, which would then run twice, once to compute and once to check. Rejected with the user.

### 2. Triggers

On `pages`:
- after insert: insert the page's row with its effective locale, computed by walking up `page_locales` from the new values (own locale, parent); the walk ends on cycles (`UNION`, and it never reads the page's own previous row);
- after update of `doc` or `parent`, only when the parent or the own locale changed: update the row the same way. A republished page with the same parent and locale costs nothing here, because its effective locale cannot have changed;
- after delete: delete the row.

On `page_locales`:
- after update of `effective_locale`, when it changed: the rows below without a locale of their own get the new value (one statement, so correct with recursive triggers on or off);
- after insert, only when a row with this parent exists: the same for pages stored before their parent;
- after delete: the rows below that inherited get NULL.

Names carry the suffix `_v2`.

### 3. Selections use `EXISTS`

The locale condition becomes `EXISTS (SELECT 1 FROM page_locales l WHERE l.id = pages.id AND l.effective_locale = ?)`, for the count and the rows. `IN` builds the full id list of the branch first and is slower for both (see the measurement).

### 4. Migration on open

If `page_locales` is missing, the repository creates it and fills it from `pages` in one transaction: own locales first, then the effective locale walking down from the pages that have one. It drops the triggers `pages_effective_locale_*_v1`, the index `pages_effective_locale` and the column `effective_locale` if present. All steps are idempotent.

## Risks / Trade-offs

- [Rollback to the version with the column] → That version adds the column and fills it on open when it is missing, which is why the column is dropped rather than left behind. While it runs, the `_v2` triggers stay in the file and keep `page_locales` current, so a later upgrade finds it correct. Its own v1 triggers then exist next to the `_v2` triggers; the upgrade drops them again.
- [Insert keeps about +0.17 ms per page] → Writing a second, small row and the walk; accepted as the cost of a derived table.
- [`DROP COLUMN` needs SQLite 3.35] → node:sqlite bundles a newer SQLite; a unit test covers the migration.

## Measurement after the change

Writes, 5,000 pages from `bench/selections.mjs`, each written once (insert) and again (replace), the three versions in turn, three rounds, ms per page, 2026-12-22.

On the container's own disk:

| Version | insert | replace |
|---|---|---|
| before `selection-speed` | 0.14 to 0.15 | 0.11 to 0.12 |
| main (column) | 0.40 to 0.44 | 0.26 to 0.29 |
| this change (side table) | 0.29 to 0.31 | 0.12 to 0.17 |

On the macOS bind mount of the development setup, where each page written to the file is expensive:

| Version | insert | replace |
|---|---|---|
| before `selection-speed` | 2.1 | 0.73 to 0.87 |
| main (column) | 3.1 to 3.5 | 1.3 to 1.6 |
| this change (side table) | 3.6 to 3.8 | 0.79 to 0.90 |

A replace is back close to the cost before `selection-speed` on both. An insert is about a quarter cheaper than main on the container's own disk, but about 15% more expensive on the bind mount: the side table adds its own pages (table and two indexes) to each transaction, and there the number of pages written dominates. The goal "insert cheaper than now" therefore holds on the container's own disk only.

Selections, `bench/selections.mjs`, ms per selection (bind mount, as in `selection-speed`):

| Pages | plain | holder | branch |
|---|---|---|---|
| 1,000 | 4.4 | 4.9 | 8.8 |
| 5,000 | 8.0 | 11.2 | 60.3 |
| 20,000 | 32.2 | 46.4 | 87.3 |

After `selection-speed` they were 30.4, 46.1 and 95.5 ms at 20,000 pages: no slower within noise.
