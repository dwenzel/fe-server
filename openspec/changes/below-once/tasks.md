# Tasks

All commands run in the DDEV node container, from the worktree. After each task the unit tests, the functional tests and lint pass.

## 1. Subtree once

- [x] 1.1 Add a contract case: `below` a page in a cycle of parents does not pick that page, and picks the pages below it. Verify it passes on the memory repository and fails on SQLite before 1.2.
- [x] 1.2 Compute the subtree once in `selectPages`, without the given page, and pass it as a list to the count and to each type's query. Verify the contract cases (all repositories, recursive triggers on) and the functional tests.
- [x] 1.3 Start the count from the subtree below 2,000 pages. Verify with a SQLite unit test that the count's plan starts from the list for a small subtree and from the pages of the types for a large one, and with the contract cases.
- [x] 1.4 Add the column `language` (holder, locale, below the language branch) to `bench/selections.mjs`, and describe the handling of `below` in the repository's header comment. Verify the bench runs and lint passes.

## 2. Measurement

- [x] 2.1 Run `bench/selections.mjs` and record it in design.md, with the columns before the change. Verify a list below a section is under 50 ms at 20,000 pages and below the language branch at least twice as fast as before.
- [x] 2.2 Validate with `npx -y @fission-ai/openspec validate --all --strict`, and verify it passes.

## Workflow follow-up

- Open one PR with the change and the implementation, assigned to the user; archive with a [DOC] commit to main after the merge.
- Record the result on board #663.
