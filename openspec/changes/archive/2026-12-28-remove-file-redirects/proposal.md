## Why

`FILE_REDIRECTS` was added as a provisional bridge: browser applications loaded data from endpoints of the source system, and that data carried site-relative file paths (such as `/fileadmin/...`) that the server could only redirect to the source's file host. The spec of the capability says it is to be retired once the server no longer needs it.

That point is reached. Views (0.10.0, 0.11.0) serve such applications from published content, whose files are uploaded and served under `/files/`. On the installation that needed the redirects, the application now runs from views, and a check of the stored content, the endpoint answers that remain and the template set found no site-relative file path that would still reach the redirects.

Keeping the redirects has costs: a second way to deliver files that bypasses publishing, a dependency on the source system being reachable from browsers, and start checks and code paths that everything else must respect (prefixes take precedence over pages).

## What Changes

- **BREAKING** Remove the setting `FILE_REDIRECTS` and the redirect router: `src/routers/fileRedirectsRouter.js`, `src/config/file-redirects.js`, their wiring in `src/server.js` (start check, overlap warning on set activation).
- A server started with `FILE_REDIRECTS` still set logs a warning that the setting is no longer supported and ignores it. It does not refuse to start, so a deployment does not fail on an unused leftover; requests under a former prefix are answered like any other path (a page or 404).
- Remove the unit and functional tests of the redirects and the `FILE_REDIRECTS` entries of the CI workflows and the contributor documentation.
- Documentation: remove "Redirecting file paths" from operators/files.md and the row from operators/settings.md; the endpoint documentation points to views for applications whose data carries file paths. CHANGELOG (Breaking changes).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `file-redirects`: retired; all four requirements are removed.

## Impact

- Code: `src/server.js`, `src/routers/fileRedirectsRouter.js`, `src/config/file-redirects.js` (removed).
- Tests: `tests/unit/routers/fileRedirectsRouter.test.js`, `tests/unit/config/file-redirects.test.js`, `tests/functional/file-redirects.test.js` (removed); a unit test for the start warning.
- CI: `.github/workflows/test.yml`, `test-matrix.yml`, `feature-test.yml` (the `FILE_REDIRECTS` env lines).
- Documentation: `documentation/operators/files.md`, `documentation/operators/settings.md`, `documentation/contributors/index.md`, `documentation/operators/endpoints.md`.
- Installations: remove `FILE_REDIRECTS` from their environment, and the source's file host from their Content Security Policy if it was only there for the redirects.
