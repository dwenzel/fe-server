# Tasks

## 1. Setting

- [x] 1.1 Add `src/config/file-redirects.js`: parse `FILE_REDIRECTS` into prefix and base pairs and check prefixes and base addresses as the design states (decision 5), with an error naming the bad entry. Verify with unit tests: valid pairs, whitespace, empty value, each refused form.
- [x] 1.2 Check at start: refuse to start on an invalid value or on a prefix overlapping `/api/` or the public path of the starting set, and log the active redirects marked provisional. Verify with a unit test of the overlap check and by starting the server once with an invalid value.

## 2. Redirects

- [x] 2.1 Add the router: GET and HEAD under a prefix answer 307 to base + path + query with `Cache-Control: max-age=300`; dot segments answer 404; other methods pass on. Mount it after the set's static files and before the API; log a warning when an activated set's public path overlaps a prefix. Verify with unit tests for the target address (query, encoded characters, base with a path) and functional tests for each scenario of the spec, with the setting given to the test server.

## 3. Documentation and checks

- [x] 3.1 README: the setting in the configuration table and a paragraph in "Images and other files", both marked provisional. Verify by reading them against the spec.
- [x] 3.2 Run all tests and the checks: unit, lint, functional twice, `openspec validate --all --strict`.

## Workflow follow-up

- After the merge: archive (commit to main). A project that needs it sets `FILE_REDIRECTS` in its deployment.
- When managed assets (change `deliver-assets`) are in place: retire the capability and remove the setting.
