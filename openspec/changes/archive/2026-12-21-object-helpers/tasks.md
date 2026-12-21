# Tasks

## 1. Helpers

- [x] 1.1 Add `omit` and `pick` to the Handlebars helpers. Names come as further arguments, as lists, or both; the input stays unchanged; a non-object gives `{}`. Verify with unit tests: names as arguments and as a list, a nested list, an unknown name, input not mutated, non-object input.
- [x] 1.2 Verify the scenario of two lists sharing a contact with a rendering test of the set renderer: one list with `hide`, one without; a template renders `{{render '@box' (omit this ../hide)}}`.

## 2. Documentation and checks

- [x] 2.1 Document the helpers in the README next to the other helpers, with the contact list example. Verify by reading it against the spec.
- [x] 2.2 Run all tests and the checks: unit, lint, functional twice, `openspec validate --all --strict`.

## Workflow follow-up

- In a project's set: `hide` on the contact list type and its own list template. In the publisher's mapping: layout to `hide`.
