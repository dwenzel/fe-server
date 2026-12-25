# Tasks

## 1. Settings

- [ ] 1.1 `CORS_ORIGINS` parsed and validated at start (`*`, `off`, list of origins); unit tests for each form and for invalid entries (path, trailing slash, no scheme)

## 2. Middleware

- [ ] 2.1 Middleware that skips `/api/v1/backend` and applies `cors` with `GET`/`HEAD`, no credentials and the configured origins; replaces `app.use(cors())` in `src/server.js`; unit tests for public read, backend request, both preflights, listed and unlisted origin, `off`
- [ ] 2.2 Functional tests against the test server: a public read and its preflight carry CORS headers, a backend request and its preflight carry none
- [ ] 2.3 Documentation: `CORS_ORIGINS` in `documentation/operators/settings.md`, the access section in `running.md`, the checklist in `index.md`; the documentation build passes in CI

## 3. Checks

- [ ] 3.1 All unit and functional tests, ESLint and `openspec validate cors-public-paths --strict` pass; the pull request proposes a changelog entry

## Workflow follow-up

- Archive the change after the implementation is merged (straight to main).
- Move #694 to done on the board.
