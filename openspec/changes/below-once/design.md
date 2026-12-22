# Design

## Context

See proposal.md for the motivation. `selectPages` adds `below` as a condition `id IN (WITH RECURSIVE below(id) AS (…) SELECT id FROM below)`. Since `selection-speed` the rows are picked per type and merged, so the condition, and with it the walk down the tree, runs once for the count and once per type. The count reads all pages of the picked types through the ordering index and checks the subtree for each.

### Measurement before the change

A probe at 20,000 pages from `bench/selections.mjs` (holder and locale, a filter on categories, newest six of two types), with the SQL the repository prepares, rewritten per variant; every variant returned the same total and entries:

| Below… | pages below | now | subtree once | subtree once, count from the list |
|---|---|---|---|---|
| the language branch | 11,110 | 601 ms | 282 ms | 313 ms |
| a section on level 1 | 1,110 | 76 ms | 49 ms | 43 ms |
| a section on level 2 | 110 | 37 ms | 35 ms | 26 ms |

The walk alone costs about 10 ms for 1,110 pages and about 100 ms for 11,110; checking a page against type, filter and locale about 20 µs. Walking `page_locales` instead of `pages` gained nothing.

A stored ancestor path in `page_locales` was probed as well: about 59, 41 and 36 ms for the three cases, but about +0.12 ms per page insert in the probe, a rewrite of the subtree when a page moves (82 ms for 1,110 pages), a fallback for cycles of parents, and ids must not contain the separator. Decided with the user on 2026-12-22: compute the subtree once, without a schema change. A stored path can follow if templates need lists below whole branches.

## Goals / Non-Goals

**Goals:**
- A list below a section under 50 ms at 20,000 pages; below a whole language branch at least twice as fast as now.
- Same results, including cycles of parents, as the memory repository.

**Non-Goals:**
- A stored ancestor path or other schema changes.
- Faster selections without `below`.

## Decisions

### 1. The subtree once per selection

Before the count, `selectPages` runs one recursive query from the given page down (`UNION`, so it ends on cycles) and gets the ids as a JSON array, leaving out the given page itself. The count and the rows take the condition `id IN (SELECT value FROM json_each(?))` with that array.

Leaving out the given page matches the memory repository: there a page is below another if that page is among its ancestors, walking up until a page repeats, so a page in a cycle is never below itself. Before this change the SQLite walk down came back to the given page on a cycle and included it.

### 2. The count starts from a small subtree

With fewer than 2,000 pages below, the count reads the pages of the subtree (`FROM (SELECT value FROM json_each(?)) CROSS JOIN pages ON pages.id = …`) instead of all pages of the picked types. `CROSS JOIN` fixes the order; without it SQLite starts from the types. The threshold lies between the measured 1,110 pages (count 31 instead of 38 ms) and 11,110 pages (237 instead of 203 ms); it is a constant in the repository.

## Risks / Trade-offs

- [The id list is passed as text and parsed once per query of a type] → For 1,110 pages this is part of the measured rows cost (about 10 ms); acceptable.
- [The threshold is fixed] → Measured on the bench's site; sites with other proportions of types may be faster with another value. It can be changed in one place.

## Measurement after the change

`bench/selections.mjs` with the new column `language` (holder and locale, below the language branch), ms per selection, 2026-12-22. Before the change, one run:

| Pages | plain | holder | branch | language |
|---|---|---|---|---|
| 1,000 | 4.0 | 5.4 | 9.0 | 43.7 |
| 5,000 | 7.9 | 11.1 | 58.3 | 191.6 |
| 20,000 | 27.5 | 39.3 | 82.3 | 612.5 |

After the change, two runs:

| Pages | plain | holder | branch | language |
|---|---|---|---|---|
| 1,000 | 3.7 to 5.0 | 4.8 to 5.6 | 6.6 to 8.3 | 24.5 to 28.6 |
| 5,000 | 7.7 to 10.4 | 10.9 to 15.8 | 31.9 to 38.8 | 91.7 to 96.3 |
| 20,000 | 26.8 to 29.9 | 39.7 to 41.5 | 44.0 to 48.2 | 293.8 to 296.6 |

A list below a section on level 1 is under 50 ms at 20,000 pages, close to the limit. Below the language branch it is about 2.1 times as fast as before; the bench varies by up to about 20% on this case between runs.

Found at implementation: walking `page_locales` for the subtree, whose index on (parent, locale) holds the ids, is faster than walking `pages` for large subtrees (11,110 pages: 119 to 128 ms against 142 to 144 ms, three rounds), unlike the probe at 1,110 pages. The subtree is walked there. At 20,000 pages, the walk is about 120 ms of the roughly 295 ms below the language branch; the rest is checking the 11,110 pages and the rows.
