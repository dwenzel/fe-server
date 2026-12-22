# Proposal

## Why

A selection of pages limited to the pages below a page (`below`) is the slowest case left in the SQLite repository. At 20,000 pages a typical teaser list below a section on the first level costs about 76 to 96 ms, against a target of 50 ms, and below a whole language branch about 600 ms. The subtree is computed by a recursive query that runs once for the count and once more for each picked type, and the count reads every page of the picked types. Board task #663, a follow-up to `selection-speed`.

## What Changes

- The SQLite repository computes the subtree of a `below` page once per selection and passes it as a list to the count and to the query of each type.
- For a small subtree the count starts from that list instead of from all pages of the picked types.
- The subtree no longer contains the given page itself when a cycle of parents leads back to it, as in the memory repository and the shared repository tests.
- `bench/selections.mjs` reports a list below the whole language branch as well.
- Results, the API and the specs stay the same.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

None. Storage internals only.

## Impact

- `src/services/storage/sqlite-repository.js`: `selectPages` and `select`.
- `tests/unit/services/storage/repository-contract.js`: `below` with a cycle of parents. `tests/unit/services/storage/sqlite-repository.test.js`: the count starts from the list below the threshold only.
- `bench/selections.mjs`: a column `language`.
