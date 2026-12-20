# Tasks

## 1. Template sets

- [x] 1.1 Define the manifest format and load a set from a configured directory, optionally assembled from a bundle directory and a description directory; verify with unit tests for a complete set and for each missing manifest entry
- [x] 1.2 Index templates by handle and reject duplicate handles; verify with unit tests including a template in a nested directory
- [x] 1.3 Validate a set (types, templates named by types, compilation) and report all problems together; verify with unit tests for each failure in the delta spec
- [x] 1.4 Activate at start with fallback to the default set, and on an authenticated request with atomic swap; document the endpoint in `spec/feServerAPI.yaml`; verify with functional tests for successful and failed activation
- [x] 1.5 Report name and version of the active set on the version endpoint; verify with a functional test
- [x] 1.6 Produce the compatibility report on activation; verify with a unit test using a set whose schema gained a required property
- [x] 1.7 Reduce `templates/` to the minimal default set (manifest, page type `default` with slot `main`, templates for page, page list, item list, error page and shell in Handlebars, Pug and Mustache, no item types); move the demo types and templates into an example set under `examples/` and start the server of the functional tests with it, locally and in CI; verify that the existing rendering tests pass against the example set and that a unit test finds no item type in the default set

## 2. Rendering

- [x] 2.1 Add `handlebars-layouts` and register layout helpers; verify with a unit test for an extended layout with a supplied and a defaulted block
- [x] 2.2 Implement the `render` helper with default-from-root, empty fallback, merge and variant suffix; verify with unit tests for each scenario in the delta spec
- [x] 2.3 Inject shared data into every render with explicit values taking precedence; verify with a unit test three levels deep
- [x] 2.4 Render the item tree leaves first and apply slot bindings (markup and list); verify with unit tests for page content, columns and an empty slot
- [x] 2.5 Hand the items picked by a selection to the template as a list of id, type and data; verify with a unit test for a filled and an empty selection
- [x] 2.6 Select templates by type definition, skip items with delivery mode `data` and ignore `template` on content, leaving the `engine` parameter as it is; verify with unit tests, update the functional tests that used content-chosen templates, and check that the existing `engine` tests still pass
- [x] 2.7 Render the shell with metadata, effective locale, set assets and page assets; verify with a functional test that checks language, title, and the loaded styles and scripts
- [x] 2.8 Answer a failed render with status 500 in the negotiated format; verify with a functional test using a type whose template refers to an unknown handle
- [x] 2.9 Remove the `engine` query parameter and the `preferredEngine` property of content, so that the set's language is the engine; remove the Pug and Mustache templates and the generic page and item templates from the default and the example set, which no request reaches any more; verify with a unit test for the engine selection and a functional test that a request naming an engine is rendered with the set's templates

## 3. Static files

- [x] 3.1 Serve the static files of the active set under its public path, ahead of page resolution; verify with functional tests for an existing and a missing file

## 4. Example set and use by a project

- [x] 4.1 Extend the example set under `examples/` with templates in nested directories, a base layout, a text item type, a two-column container type using both kinds of slot binding, and a list type with a selection, with neutral names and content; verify with a functional test that publishes a page using all of them and checks the markup
- [x] 4.2 Make the set location configurable by environment variable and describe in the README how a project runs a released server with its own set; verify by starting the server with the example set copied to a directory outside the repository

## 5. Integration

- [x] 5.1 Run `npm run lint`, `npm run test:unit` and the functional tests against a running server; verify that all pass (in the DDEV node service the npm scripts cannot run their `node_modules/.bin` links, board #601; the same tools were run by path: ESLint, Jest with `TEST_TYPE=unit` and `TEST_TYPE=functional`)
