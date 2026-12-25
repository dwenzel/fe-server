# Tasks

## 1. Constant-time comparison

- [ ] 1.1 `apiKeyMatches(sent)` in `src/middleware/auth.js`: SHA-256 of sent (missing header as empty string) and configured key, compared with `crypto.timingSafeEqual`; `validateApiKey` uses it; unit tests for match, mismatch, missing header, a key differing only in the last character, and keys shorter and longer than the configured one
- [ ] 1.2 The target guard in `src/middleware/target.js` uses `apiKeyMatches` instead of `!==`; its existing unit and functional tests pass unchanged

## 2. Minimum key length

- [ ] 2.1 `apiKeyProblem(env)` refuses a key shorter than 32 characters outside `NODE_ENV=test`, with a message that names the setting, the minimum and the actual length and a way to generate a key, and does not contain the key; unit tests for 31, 32 characters, a short key under `NODE_ENV=test`, and that the message does not contain the key
- [ ] 2.2 `docker-compose.yml` (`api` service) and `docker/check-image.sh` use keys of at least 32 characters; `docker/check-image.sh` additionally checks that a container with a short key does not start and names `API_KEY`; the Docker test workflow passes
- [ ] 2.3 Documentation: README, `documentation/getting-started.md`, `documentation/operators/settings.md`, `index.md` and `container.md` state the minimum and use a generated key (`openssl rand -hex 32`) instead of `secret`; the documentation build passes in CI

## 3. Checks

- [ ] 3.1 All unit and functional tests, ESLint and `openspec validate api-key-hardening --strict` pass; the pull request proposes a changelog entry with the breaking change and its migration

## Workflow follow-up

- Archive the change after the implementation is merged (straight to main).
- Move #714 and #715 to done on the board.
