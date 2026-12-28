# Tasks

## 1. Code

- [ ] 1.1 Remove `src/routers/fileRedirectsRouter.js`, `src/config/file-redirects.js` and their wiring in `src/server.js` (start check, log line, overlap warning on activation, router mount)
- [ ] 1.2 Warn once at start when `FILE_REDIRECTS` is set: no longer supported and ignored; unit test

## 2. Tests and CI

- [ ] 2.1 Remove the unit and functional tests of the redirects
- [ ] 2.2 Remove `FILE_REDIRECTS` from the CI workflows and the contributor documentation's test command

## 3. Documentation

- [ ] 3.1 operators/files.md: remove "Redirecting file paths"; operators/settings.md: remove the row; operators/endpoints.md: point to views for applications whose data carries file paths
- [ ] 3.2 CHANGELOG: Unreleased, Breaking changes, with the migration
