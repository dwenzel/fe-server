# Tasks

All commands run in the DDEV node container, from the worktree. After each task the unit tests, the functional tests and lint pass.

## 1. Side table

- [x] 1.1 Replace the column, its index and the v1 triggers by `page_locales` and the `_v2` triggers, with the migration on open, and translate the locale condition to `EXISTS`. Verify the shared repository tests (all repositories, recursive triggers on), the functional tests and lint.
- [x] 1.2 Rewrite the SQLite tests for the effective locale: migration from a file with the column and v1 triggers (column, index and triggers gone, selections as before), migration from a file created before `selection-speed`, a writer that does not know the table, and a replace with unchanged parent and locale that leaves `page_locales` untouched. Verify they pass.
- [x] 1.3 Update the repository's header comment, and verify lint passes.

## 2. Measurement

- [x] 2.1 Measure writes on the container's own disk against the state before (probe of the design) and run `bench/selections.mjs`; record both in design.md. Verify selections are no slower than after `selection-speed` within noise.
- [x] 2.2 Validate with `npx -y @fission-ai/openspec validate --all --strict`, and verify it passes.

## Workflow follow-up

- Open one PR with the change and the implementation, assigned to the user; archive with a [DOC] commit to main after the merge.
- Record the result on board #662.
