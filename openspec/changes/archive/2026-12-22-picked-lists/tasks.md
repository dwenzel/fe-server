# Tasks

All commands run in the DDEV node container. After each task the unit tests, the functional tests and lint pass.

## 1. Picked entries

- [x] 1.1 Extend `SELECTION_SCHEMA` with `ids` (non-empty, distinct UUIDs) and require `type` or `ids`. Verify with unit tests: a selection with ids only, with ids and a type, and the malformed cases of the spec (empty list, not a UUID, an id twice, neither type nor ids).
- [x] 1.2 Add repository contract cases for listed entries: listed order, missing id, type and limit with the total, a stated ordering, `below`, an embedded item, the holding page, and listed pages in another locale (picked). Implement them in the memory repository and `applySelection`, and in the SQLite repository with `json_each`. Verify on both repositories.
- [x] 1.3 Pass all types of the picked kind from `SelectionResolver` when a selection lists ids without a type. Verify with a functional test: a page holding a list of picked pages delivers them in the listed order, leaves out its own id and an unknown id, and keeps a listed page of another locale.

## 2. File sizes

- [x] 2.1 Add the helper `formatFileSize` with `locale`, `decimals` and `base`. Verify with unit tests: the scenarios of the spec, base 1000, other decimals, zero, and the boundaries between units.

## 3. Documentation and checks

- [x] 3.1 Describe `ids` in the README section "Selections" (with an example of the listed order and of a stated ordering), and add `formatFileSize` to the helper table.
- [x] 3.2 Run the unit tests, lint, the functional tests twice and `npx -y @fission-ai/openspec validate --all --strict`, and verify that all pass.

## Workflow follow-up

- Open the planning PR to main, assigned to the user; implement after the user has merged it.
- Open the implementation PR; after the user has merged it, archive the change with a [DOC] commit directly to main.
- Tell the publisher session when the implementation is merged (fortlet-publisher PR #55 waits for it).
