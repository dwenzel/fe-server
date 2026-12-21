# Tasks

All commands run in the DDEV node container, from the worktree (`/app/.worktrees/selection-speed`). After each task the unit tests, the functional tests and lint pass.

## 1. Shared repository tests for the guarantees

- [x] 1.1 Add repository contract cases for the effective locale after tree changes: a page moved to another branch, a branch locale set, changed and removed, a page stored before its parent, an ancestor removed, and a cycle of parents. Verify they pass on the memory and the SQLite repository with the current code.
- [x] 1.2 Add contract cases for filters on list properties after writes: an entry whose categories change, a removed entry, an embedded item with matching values (not picked), values of mixed kinds and objects. Verify they pass on both repositories with the current code.
- [x] 1.3 Add contract cases for orderings over several types with limit and offset, ascending and descending, missing values and equal values (tie by id), with and without plain kinds. Verify they pass on both repositories with the current code.
- [x] 1.4 Extend `bench/selections.mjs` to report the time to write the site, and record the figures before the change in design.md. Verify the bench runs at 1,000, 5,000 and 20,000 pages.

## 2. Stored effective locale

- [ ] 2.1 Add the column `effective_locale`, its index and the versioned triggers on `pages` to the SQLite repository, with the fill on open when the column is missing. Verify with a unit test that a file created with the earlier schema is migrated on open and selects as before.
- [ ] 2.2 Translate the locale of a holding page to `effective_locale = ?` in `selectPages`. Verify the contract cases of 1.1, a run with `PRAGMA recursive_triggers = ON`, and the functional tests.
- [ ] 2.3 Describe the derived column and its triggers in the repository's header comment, and verify lint passes.

## 3. Value table for properties without a plain kind

- [ ] 3.1 Add the tables `selection_properties` and `selection_values` and the versioned triggers on `pages` and `items` (independent items only). Verify with unit tests that writes, updates and removals keep the rows of a registered property current.
- [ ] 3.2 Register a property and fill its values on the first selection that filters on it, falling back to `json_each` if that fails. Translate the filter to `IN` for the count and `EXISTS` for the rows. Verify the contract cases of 1.2, a unit test for the fallback, and the functional tests.
- [ ] 3.3 Describe the value table in the repository's header comment, and verify lint passes.

## 4. Ordering per type

- [ ] 4.1 Write plain order terms as `(p IS NULL) ASC, p dir`, and create an index on (type, the order terms, id) for each ordering on first use. Verify with a unit test that the plan of the per-type query uses the index and no temporary sort for both directions.
- [ ] 4.2 Select the rows per type with limit plus offset, merged with `UNION ALL` and ordered outside, when every ordered property is plain and a limit is given. Verify the contract cases of 1.3 and the functional tests.

## 5. Measurement

- [ ] 5.1 Run `bench/selections.mjs` at 1,000, 5,000 and 20,000 pages and record the selection and write figures in design.md, section "Measurement after the change". Verify the target: under 50 ms per selection at 20,000 pages in all three columns. If `branch` misses it, file a follow-up on the board.
- [ ] 5.2 Validate the specs with `npx -y @fission-ai/openspec validate --all --strict`, and verify it passes.

## Workflow follow-up

- Open the planning PR to main, assigned to the user; implement after the user has merged it.
- Open the implementation PR; after the user has merged it, archive the change with a [DOC] commit directly to main.
- Record the result on board #658 and move it with a reason.
