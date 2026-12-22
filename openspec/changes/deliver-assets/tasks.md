# Tasks

## 1. External addresses (first step)

- [x] 1.1 Describe in the documentation how a project publishes file references as absolute external addresses and what that implies for delivery; verify with a functional test that publishes an item with an external image address and finds the address unchanged in the rendered page

## 2. Settings and storage

- [x] 2.1 Add `src/config/files.js` with `FILES_DIRECTORY`, `FILE_MAX_SIZE`, `FILE_TYPES` and `FILE_RETENTION`, their defaults and named errors, reported in `server.js` before stopping; verify with unit tests for defaults, valid values and each invalid value
- [x] 2.2 Add a file store: streaming a body to a temporary file while computing its digest, moving it into place when it matches, metadata in a table of the content database, existence checks for one and many digests, reading for delivery; verify with unit tests for a new file, a repeated file, a mismatching digest, a size above the limit, and a list of digests

## 3. Upload and delivery

- [x] 3.1 Add the backend endpoints `PUT` and `HEAD /api/v1/backend/files/{digest}` and `POST /api/v1/backend/files/missing`, with the API key, and document them in `spec/feServerAPI.yaml`; verify with functional tests for first and repeated upload, a mismatching digest, a disallowed type, a too large file, a missing key and the list of missing files
- [x] 3.2 Add delivery of `GET` and `HEAD /files/{digest}/{name}`, mounted before the pages, with media type, `ETag`, caching headers and a script-blocking policy for SVG; verify with unit and functional tests for a held file, an unknown digest, a malformed path and the headers

## 4. References

- [x] 4.1 Collect managed references from the data and slots of pages, items and shared documents; refuse writes that name files the server does not hold, naming them; keep the reference index on write and removal; verify with unit tests for nested and list values, and a functional test that fails, uploads and succeeds

## 5. Removal

- [x] 5.1 Remove unreferenced files after the retention period, at start and once a day, with an injectable clock; verify with unit tests for a replaced reference, a file uploaded ahead of publication and a file still referred to

## 6. Documentation and checks

- [x] 6.1 Describe managed files, the endpoints, the settings and the relation to the file redirects in the README; add the settings to the CI workflows where needed
- [x] 6.2 Run lint, the unit tests and the functional tests against a running server, and `openspec validate --all --strict`; verify that all pass
