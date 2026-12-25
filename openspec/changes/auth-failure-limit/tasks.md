# Tasks

## 1. Settings

- [x] 1.1 `AUTH_FAILURE_LIMIT`, `AUTH_FAILURE_WINDOW` and `TRUST_PROXY` read and validated at start (invalid values stop the server and name the setting); `trust proxy` set from `TRUST_PROXY`; unit tests for defaults, valid and invalid values
- [x] 1.2 Operator documentation: the three settings in `documentation/operators/settings.md`, `TRUST_PROXY` behind a reverse proxy, the checklist for a public server; the documentation build passes in CI

## 2. Limiter

- [x] 2.1 In-memory limiter (count failures per address in a fixed window, block at the limit, `Retry-After`, removal of expired entries, cap of 10,000 addresses) with an injectable clock; unit tests for counting, blocking, expiry, other addresses, the cap and `AUTH_FAILURE_LIMIT=0`
- [x] 2.2 `validateApiKey` asks the limiter before comparing (429 with `Retry-After`, key not compared) and reports failures; one warning per block with address and duration, never the key; unit tests for 401 up to the limit, 429 after it also with the valid key, and the log entry
- [x] 2.3 Functional test against a server with a small limit and window: wrong keys up to the limit give 401, then 429 with `Retry-After`, the health endpoint and a delivered page still answer, and after the window a valid key is accepted

## 3. Checks

- [x] 3.1 All unit and functional tests, ESLint and `openspec validate auth-failure-limit --strict` pass; the pull request proposes a changelog entry

## Workflow follow-up

- Archive the change after the implementation is merged (straight to main).
- Move #716 to done on the board.
