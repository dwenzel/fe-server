# Tasks

## 1. Helpers

- [ ] 1.1 Add `object`, returning a copy of the hash of its call (`{}` without one). Verify with unit tests: named values, nesting, values from other helpers, and a rendering test of the set renderer passing an object to `render`.
- [ ] 1.2 Add `daysBetween` to the date helpers, comparing calendar days in `TIME_ZONE`. Verify with unit tests for each scenario of "Counting days between dates", including a negative count and a year boundary.

## 2. Documentation and checks

- [ ] 2.1 Add both helpers to the README helper table, with the teaser example. Verify by reading it against the spec.
- [ ] 2.2 Run all tests and the checks: unit, lint, functional twice, `openspec validate --all --strict`.
