# Tasks

## 1. Implementation

- [x] 1.1 Check `entryData` in slot bindings (object, keys non-empty and not the entry key, paths starting with `id`, `type` or `data`, list bindings only); verify with unit tests for a valid binding and each violation
- [x] 1.2 Put the named values of each child into its list entry, leaving out missing values; verify with a unit test for the scenario in the delta spec, including a child without the value and a child delivered as data
- [x] 1.3 Use `entryData` in a type of the example set and describe it in the README; verify with a functional test that renders an item of that type and checks the entries

## 2. Integration

- [x] 2.1 Run lint, unit tests and the functional tests against a running server; verify that all pass
