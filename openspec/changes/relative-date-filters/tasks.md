# Tasks

All commands run in the DDEV node container. After each task the unit tests, the functional tests and lint pass.

## 1. Relative bounds

- [ ] 1.1 Allow `{ today: <integer> }` (no other properties) for `from` and `to` in `SELECTION_SCHEMA`, and keep `equals` and `in` to fixed values. Verify with unit tests: a relative `from`, a relative `to`, both, and the malformed cases of the spec (relative value in `equals` and in `in`, a fraction of a day, an unknown property).
- [ ] 1.2 Add a function that resolves the relative bounds of a selection to fixed ones for a given time and time zone (`from` → `YYYY-MM-DD`, `to` → `YYYY-MM-DD~`), returning a copy and leaving fixed bounds and the input untouched. Verify with unit tests: today, positive and negative days, a month and a year boundary, the time zone scenario of the spec (23:30 UTC on 11 March 2027 in Europe/Berlin gives 12 March), and a date-time of the last day matching the resolved `to` with `compareValues`.
- [ ] 1.3 Resolve relative bounds in `SelectionResolver` once per resolution with the configured time zone and an injectable clock (default the current time), before the store is called. Verify with a unit test of the resolver with a fixed clock, and with repository contract cases on both repositories that the resolved bounds pick dates and date-times of the day and leave out numbers.

## 2. Delivery

- [ ] 2.1 Verify with a functional test: a page holding a list of event pages from today, ordered by start date, delivers today's and tomorrow's events and not yesterday's; the test creates its events relative to the server's current date in its time zone, so it does not depend on the day it runs.

## 3. Documentation and checks

- [ ] 3.1 Document relative bounds in `spec/feServerAPI.yaml` (`Selection` filter `from`/`to`) and in the README section "Selections", with the upcoming events example, the time zone and the note that a future cache must not outlive the day.
- [ ] 3.2 Run the unit tests, lint, the functional tests twice and `npx -y @fission-ai/openspec validate --all --strict`, and verify that all pass.

## Workflow follow-up

- Open the planning PR to main, assigned to the user; implement after the user has merged it.
- Open the implementation PR; after the user has merged it, archive the change with a [DOC] commit directly to main.
- Then tell the test project that relative bounds are available.
