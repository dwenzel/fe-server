# Tasks

## 1. Type definitions

- [x] 1.1 Add a type registry that loads definitions from a configured directory and rejects the whole set on an invalid or duplicate definition; verify with unit tests for a valid set, an invalid schema and a duplicate name
- [x] 1.2 Move `ajv` and `ajv-formats` to runtime dependencies and compile each schema once at load; verify with `npm ls ajv` and a unit test that validates nested data
- [x] 1.3 Resolve derived types at load (combined schema, inherited slots, delivery mode and template) and reject an unknown base, a base of the other kind and a cycle; verify with unit tests for each scenario in the delta spec
- [x] 1.4 Add read endpoints for the list of definitions and a single definition, and document them in `spec/feServerAPI.yaml`; verify with functional tests including the 404 case, the base of a derived type in the list, and the OpenAPI conformance test
- [x] 1.5 Add a small set of definitions for the bundled demo templates (page type `default`, item types for the existing fixtures); verify that the server starts with them and the list endpoint returns them

## 2. Items and slots

- [x] 2.1 Replace the fixed type list and the status check with validation against the registry, returning every violation with its location, and drop `parent`; verify with unit tests for unknown type, missing required property and valid nested data
- [x] 2.2 Accept `slots` on pages and items with embedded items and references, validated against the slot names of the type and recursively against the types of the embedded items; verify with unit tests for two columns, an undefined slot and an invalid embedded item
- [x] 2.3 Store embedded items with their parent, replace and remove them with it, keep them readable by id and answer direct writes with status 409; verify with functional tests for each scenario in the delta spec
- [x] 2.4 Treat items written through the item endpoints as independent, check that references resolve to independent items, and reject cycles; verify with unit tests and a functional test with one item referenced from two pages
- [x] 2.5 Remove references when an independent item is removed; verify with a functional test that reads the referring page afterwards
- [x] 2.6 Update `Item` and `Page` in `spec/feServerAPI.yaml`, the fixtures and the existing item tests to `data` and `slots`; verify with `npm run test:unit`, the functional item tests and the OpenAPI conformance test

## 3. Pages

- [x] 3.1 Add `type` (default `default`), `data`, `locale` with inheritance and `assets`, validated on write; verify with unit tests for each rejection in the delta spec
- [x] 3.2 Refuse deletion of any page with child pages and remove the page's embedded items with it, leaving referenced independent items stored; verify with functional tests
- [x] 3.3 Restrict `locale` to a language with optional script and region, store it in canonical spelling and accept only the locales configured for the site (`LOCALES`), refusing to start with an invalid entry; verify with unit tests for each rule and a functional test for the canonical spelling

## 4. Selections

- [x] 4.1 Define the selection format with a schema that type definitions can refer to, and validate selections on write; verify with unit tests for a valid selection, an undefined type and a malformed filter
- [x] 4.2 Resolve selections over independent items including derived types, with value, set and range filters, ordering, limit and offset; verify with unit tests for each scenario in the delta spec
- [x] 4.3 Resolve selections of pages including derived page types and the limit to a branch, delivering each page with its path and without slots; verify with unit tests for each scenario in the delta spec
- [x] 4.4 Add the public query for independent items and for pages of a type with the total number of matches; document it in `spec/feServerAPI.yaml`; verify with functional tests including the undefined type

## 5. Delivery

- [x] 5.1 Build the item tree of a page from its slots, with references and selections resolved, and include it in the page JSON; verify with functional tests for nested items, a referenced item, a selection and a page without items
- [x] 5.2 Deliver the data of an item with delivery mode `data` by id; verify with a functional test
- [x] 5.3 Adapt the bundled demo templates to read `data` and the item tree; verify with the existing template rendering tests

## 6. Integration

- [ ] 6.1 Run `npm run lint`, `npm run test:unit` and the functional tests against a running server; verify that all pass
