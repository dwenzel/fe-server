# Tasks

## 1. External addresses (first step)

- [ ] 1.1 Describe in the documentation how a project publishes file references as absolute external addresses and what that implies for delivery; verify with a functional test that publishes an item with an external image address and finds the address unchanged in the rendered page

## 2. Managed assets

- [ ] 2.1 Decide how variant data is mapped to the keys existing templates read, and choose the image processing library; verify by recording both decisions in `design.md`
- [ ] 2.2 Add asset storage behind the repository interface with upload, existence check and delivery of originals, including the allowed media types; document the endpoints in `spec/feServerAPI.yaml`; verify with functional tests for first upload, repeated upload, existence check and a disallowed type
- [ ] 2.3 Recognise managed references during validation of a publication and reject publications with missing assets; verify with a functional test that fails, uploads, and succeeds
- [ ] 2.4 Read variant definitions from the template set manifest and reject invalid ones on activation; verify with unit tests
- [ ] 2.5 Produce variants on first request with crop area and focus point, keep them, and answer unknown variant names with status 404; verify with tests that check the dimensions of the result and that a crop of the left half contains no content from the right half
- [ ] 2.6 Replace managed references with variant data when preparing template data; verify with a unit test
- [ ] 2.7 Remove unreferenced assets after the retention period; verify with a unit test using a shortened period

## 3. Integration

- [ ] 3.1 Run `npm run lint`, `npm run test:unit` and the functional tests against a running server; verify that all pass
