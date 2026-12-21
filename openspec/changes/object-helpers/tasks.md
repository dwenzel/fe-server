# Tasks

## 1. Helpers

- [ ] 1.1 Add `omit` and `pick` to the Handlebars helpers. Names come as further arguments, as lists, or both; the input stays unchanged; a non-object gives `{}`. Verify with unit tests: names as arguments and as a list, a nested list, an unknown name, input not mutated, non-object input.
- [ ] 1.2 Verify the scenario of two lists sharing a contact with a rendering test of the set renderer: one list with `hide`, one without; a template renders `{{render '@box' (omit this ../hide)}}`.

## 2. Documentation and checks

- [ ] 2.1 Document the helpers in the README next to the other helpers, with the contact list example. Verify by reading it against the spec.
- [ ] 2.2 Run all tests and the checks: unit, lint, functional twice, `openspec validate --all --strict`.

## Workflow follow-up

- In fe-server-dena: `hide` on `contact-list` and its own list template. In the mapping: layout to `hide`.
