# Design

## Context

See proposal.md for the motivation. The SQLite repository (`src/services/storage/sqlite-repository.js`) stores pages and items as JSON in a `doc` column, with columns for what is looked up directly. Selections are translated into one count and one query for the rows:

- A property that every picked type declares as a plain value is compared directly. An index on (type, property) is created when a selection first uses it.
- Any other property, for example a list of categories, is evaluated per candidate with `json_each` over its JSON.
- The locale of a holding page is applied with a recursive query over the language branch. It reads the virtual generated column `locale` (`json_extract(doc, '$.locale')`), which parses the JSON of each page in the branch.
- `below` is applied with a recursive query over the subtree of the given page.

Through the API a page's parent must be stored, and a page with children cannot be removed. The repository itself allows both, and the memory repository computes the effective locale on each call, robust against missing parents and cycles.

### Measurement before the change

`bench/selections.mjs`, 20,000 pages, two language branches, a typical teaser list (types article and event, two of twenty categories, newest first, six entries), in ms per selection, run in the DDEV node container on 2026-12-21:

| Pages | plain | holder | branch |
|---|---|---|---|
| 1,000 | 44.8 | 88.4 | 58.0 |
| 5,000 | 213.5 | 394.5 | 313.6 |
| 20,000 | 750.5 | 1,073.3 | 753.8 |

Parts at 20,000 pages, measured with raw SQL on the same data (a probe outside the repository):

| Part | Now | With the fix |
|---|---|---|
| Count, type and categories filter | 311 ms (`json_each`) | 46 ms (value table) |
| Rows, ordered over two types, limit 6 | 175 ms | 2.8 ms (per type through the index, then merged; with filter and locale) |
| Locale recursion over one branch (11,111 pages) | 230 ms | 130 ms with a stored own locale, 62 ms with a covering index and `UNION ALL` |
| Count with holder and locale | (part of 1,073) | 213 ms with a stored own locale, 36 ms with a stored effective locale |

## Goals / Non-Goals

**Goals:**
- Target: a typical teaser list at 20,000 pages costs less than 50 ms per selection in each of the three bench columns (plain, holder, branch), measured with `bench/selections.mjs` in the DDEV node container. The target is recorded here and in the bench, not in the spec, because timings depend on hardware.
- Identical results: the same entries in the same order, with the same total, as before and as the memory repository.
- Correct derived data whatever writes to the database file, including an older server version after a rollback.

**Non-Goals:**
- Orderings by properties without a plain kind (mixed or list values). They keep the current translation, without an index.
- Faster `below` by a stored path or similar. It is measured; if it misses the target, a follow-up is filed.
- Changes to the memory repository, the API, the selection schema or templates.
- Caching of selection results.

## Decisions

### 1. A stored effective locale, maintained by triggers

Pages get a stored column `effective_locale` with an index on (effective_locale, type). A selection by locale becomes `effective_locale = ?`.

Triggers on `pages` keep it current in the transaction of each write:
- After an insert, or an update of `doc` or `parent`: the page's effective locale is its own locale, or else the effective locale of its parent, or NULL.
- When a page's effective locale changes, or a page is inserted (its children may already be stored) or removed: the descendants without a locale of their own get the new value (NULL after a removal). The walk uses a recursive query with `UNION`, which ends on cycles. It runs only when the value changes, so republishing a page with an unchanged locale does not walk its subtree.

The existing virtual column `locale` (the page's own locale) stays and is used by the triggers.

Alternatives:
- A stored own locale only, as first planned: the recursion over the branch remains and costs 60 to 130 ms per request at 20,000 pages (see the measurement). Rejected.
- Maintenance in the repository's write methods in JavaScript: easier to read, but a writer that does not know about it leaves stale data, so a rollback followed by an upgrade would need a rebuild. Triggers live in the database file and run for any writer. Chosen with the user: triggers.

### 2. A value table for properties without a plain kind, filled on first use

Two tables:
- `selection_properties (kind, property, path)`: the properties that selections have filtered on without a plain kind, per kind (page or item).
- `selection_values (kind, property, type, value, id)`, without rowid, primary key (kind, property, value, type, id), and an index on (kind, id). One row per value: for a list, one per element; for a plain value, one row; for an object or a missing property, none. `type` and `value` are the JSON type and value as `json_each` gives them.

When a selection first filters on such a property, the repository adds it to `selection_properties` and fills its values from the stored documents, in one transaction. If that fails, for instance while another connection writes, the selection is answered with `json_each` as now, and the repository tries again next time, as with the indexes.

Triggers on `pages` and on `items` (only independent items, `holder_kind IS NULL`) replace the value rows of a document on insert, on update of `doc` and on delete, for every property listed in `selection_properties` of that kind. They select over the registry with `json_each`, so new properties need no new trigger.

A filter on such a property keeps the existing value condition (text matching a stored number or boolean, ranges by kind), applied to `type` and `value` of the table:
- for the count: `id IN (SELECT id FROM selection_values WHERE kind = ? AND property = ? AND <condition>)`;
- for the limited rows: a correlated `EXISTS` on (kind, id). The probe showed `IN` builds the whole id list first (14 ms), while `EXISTS` touches only the rows scanned (2.8 ms). For the count, `IN` is faster (36 against 80 ms).

For a value or a set, the condition also states `value IN (…)` over every stored value that can match (text also as a number or boolean, booleans as 1 and 0), so that the values are looked up by key. Without it SQLite does not use the key for the `OR` of the per-kind alternatives and reads all values of the property (found at implementation: count 66 instead of 21 ms at 20,000 pages). Ranges read the values of the property, still without reading JSON.

Alternatives: all leaf values of every document (no first-use delay, but a large table and more cost on every write); chosen with the user: on first use.

### 3. Ordering per type through an index, merged in SQL

When every ordered property has a plain kind, the rows are selected per type: one subquery per type, ordered and limited to limit plus offset, combined with `UNION ALL` and ordered, limited and offset once more outside. The merge runs in SQL, so values compare with SQLite's collation exactly as before. JavaScript compares strings differently from SQLite's binary order.

Each order term `p dir NULLS LAST` is written as `(p IS NULL) ASC, p dir`. An index on (type, (p IS NULL), p dir, …, id), one per ordering used, is created on first use, like the existing indexes. With this index the subquery for one type reads its entries in order, both ascending and descending, and stops after limit plus offset, without a sort of the whole type. The tie-break `id ASC` is part of the index; without it SQLite sorts every row of the type again (probe: 23 ms against 2.8 ms).

Without a limit, or with an ordering that is not plain, the rows are selected as now.

### 4. The count stays one query

The total counts all matches over all types in one query, with the value table and the effective locale. At 20,000 pages the probe puts it at 20 ms plain and 36 ms with holder and locale. That makes it the largest part of a request after the change.

### 5. Migration on open

On open, the repository adds what is missing: the column `effective_locale`, its index, the tables, and the triggers. If the column was missing, it fills it once in one transaction. Trigger names carry a version suffix (`_v1`), so a later change can replace them. All steps are idempotent.

## Risks / Trade-offs

- [Logic in triggers is less visible than code] → The repository's header comment describes the derived data and the triggers. The shared repository tests cover every case of the spec delta and the repository-only cases (a page stored before its parent, an ancestor removed, a cycle), on both repositories.
- [Write cost] → Each page write runs the locale trigger and, for registered properties, the value triggers. The bench measures the time to write the 20,000 pages before and after, and the result is recorded below. Walking a subtree happens only when an effective locale changes. Measured after group 2 at 5,000 pages on the bind mount: +29% for a first insert, +22% for a replace. Supplying the value in the repository's own upsert, with triggers that correct it only when it differs, saved about half of the insert overhead and none of the replace overhead, and would put the logic in two places. Decided with the user on 2026-12-22: accept the cost and keep the triggers simple.
  Corrected after group 4, comparing the old and the new repository alternately at 5,000 pages: +55% (insert) and +60% (replace) on the bind mount; on the container's own disk 2.8 times (insert) and 2.3 times (replace), about +0.15 to 0.27 ms per page. Nearly all of it comes from the effective-locale triggers; the value triggers and the new index are negligible on that disk. A trigger that takes the parent's stored value after a cycle check on `parent` only gained nothing; the trigger's second write of the row alone costs about 0.1 ms per page. Decided with the user on 2026-12-22: accept it here; reducing it is board task #662.
- [`PRAGMA recursive_triggers`] → The repository does not set it. The descendant walk updates all descendants in one statement, so it is correct with the setting on or off. A test runs the tree changes with the setting on.
- [Rollback to an older version] → The older version ignores the column and the tables. The triggers stay in the file and keep the derived data correct while the older version writes. A later upgrade finds everything present.
- [The registry only grows] → A property used once stays indexed and costs on writes. This is acceptable for the few list properties of a template set. Removing entries is left to a later change if needed.
- [A value table filled on first use costs once] → At 20,000 pages filling is a single statement, measured at implementation and recorded below.

## Migration Plan

- Deploy: the first open of an existing file adds the column, the tables and the triggers and fills the effective locale. Value tables are filled per property when a selection first uses it.
- Rollback: deploy the older version. No step is needed; see the risks above.

## Measurement after the change

The bench now also reports the time to write the site, one page per write (one transaction each). Before the change, run again with that column on 2026-12-21, in ms:

| Pages | plain | holder | branch | write (all pages) |
|---|---|---|---|---|
| 1,000 | 37.8 | 74.2 | 50.6 | 1,590 |
| 5,000 | 187.7 | 352.9 | 283.1 | 7,336 |
| 20,000 | 737.5 | 1,047.0 | 743.4 | 28,308 |

After the change, 2026-12-22, same setup:

| Pages | plain | holder | branch | write (all pages) |
|---|---|---|---|---|
| 1,000 | 3.7 | 5.5 | 10.2 | 2,361 |
| 5,000 | 8.2 | 15.0 | 65.5 | 12,016 |
| 20,000 | 30.4 | 46.1 | 95.5 | 49,468 |

The target is met for plain and holder (under 50 ms at 20,000 pages) and missed for branch (95.5 ms, from 743). Breakdown of branch at 20,000 pages: count 49 ms, rows 35 ms; the recursive query for `below` runs once for the count and once per type. A covering index on (parent, id) made it slower (131 ms), because SQLite chose another plan. Decided with the user on 2026-12-22: a faster `below` is board task #663. The write times are on the bind mount; see the risk on write cost.
