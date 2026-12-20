# Tasks

## 1. Storage

- [x] 1.1 Introduce the repository interface with asynchronous calls, defined by the operations listed in `design.md`, taking over what fits from `feature/persistence`, and move the two maps behind it; verify that all existing unit and functional tests pass
- [x] 1.2 Add the SQLite implementation on `node:sqlite` with one transaction per publication and indexes on path, type and selection properties; verify with unit tests for write, restart, a transaction interrupted before commit, and a read during a write that returns either the state before or after it
- [x] 1.3 Make the location of the database file configurable and extend the test reset mechanism to clear it; verify with the functional tests run twice in a row against one server
- [x] 1.4 Write one test suite for the repository interface that runs against every implementation; verify that it passes for the SQLite implementation, on a file and in memory

## 2. Publications

- [x] 2.1 Make writing a page with its slots, and writing an independent item, atomic: validate the whole document, then replace the stored state in one step; document it in `spec/feServerAPI.yaml`; verify with functional tests for first publication, republication with fewer items and repeated publication
- [x] 2.2 Reject invalid publications as a whole with all violations listed by id; verify with a functional test that the stored state is unchanged afterwards
- [x] 2.3 Add unpublishing with the child page rule; verify with functional tests including the 404 on the page's path

## 3. Batches

- [ ] 3.1 Add the batch endpoint for pages, independent items and removals with dependency ordering and a per-entry result; verify with functional tests for parent and child in either order, a page referring to an item of the same batch, one failing entry, and a child of a rejected parent
- [ ] 3.2 Make the request body limit configurable; verify with a functional test that a body above the limit is answered with status 413

## 4. Shared data

- [ ] 4.1 Add endpoints to publish, read and remove named shared documents, optionally per locale; verify with functional tests
- [ ] 4.2 Provide shared documents to rendering by the page's effective locale, with an empty object for a missing one; verify with unit tests and one functional test that changes a document and reads a page again

## 5. Target and status

- [ ] 5.1 Add the target name to the configuration and the version endpoint, and refuse publications and batches stating another target with status 409; verify with functional tests
- [ ] 5.2 Record publication time and fingerprint per page and per independent item and add the status endpoint; verify with functional tests that the fingerprint is stable for identical content and changes with the content

## 6. Integration

- [ ] 6.1 Run `npm run lint`, `npm run test:unit` and the functional tests against a running server; verify that all pass
