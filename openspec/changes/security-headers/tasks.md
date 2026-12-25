# Tasks

## 1. Settings

- [ ] 1.1 `SECURITY_HEADERS` (`on`/`off`), `FRAME_OPTIONS` (`SAMEORIGIN`/`DENY`/`off`) and `HSTS_MAX_AGE` (whole number ≥ 0, 0 or unset = off) parsed and validated at start; unit tests for defaults, valid and invalid values

## 2. Headers

- [ ] 2.1 `app.disable('x-powered-by')` and a header middleware mounted before all routes; unit tests for defaults, `FRAME_OPTIONS=off`/`DENY`, HSTS, `SECURITY_HEADERS=off`, and that a header set by a route is kept
- [ ] 2.2 Functional tests: a delivered page, the version endpoint and an uploaded SVG carry the expected headers and no `X-Powered-By`
- [ ] 2.3 Documentation: the three settings in `documentation/operators/settings.md`, `running.md`, the checklist in `index.md`, and a note on `FRAME_OPTIONS=off` for CMS previews on another host in the publisher documentation; the documentation build passes in CI

## 3. Checks

- [ ] 3.1 All unit and functional tests, ESLint and `openspec validate security-headers --strict` pass; the pull request proposes a changelog entry with the breaking change

## Workflow follow-up

- Archive the change after the implementation is merged (straight to main).
- Move #695 to done on the board.
