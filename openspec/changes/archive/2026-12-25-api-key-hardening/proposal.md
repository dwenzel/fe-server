# Proposal

## Why

The API key is the only protection of the backend API, and two weaknesses make it easier to obtain than it should be. The key in the `X-Api-Key` header is compared with an ordinary string comparison, which can stop at the first differing character and so lets response times reveal how much of a guessed key is right. And any non-empty key is accepted at start, so an installation can run with a key such as `secret` that can be guessed in a few attempts.

## What Changes

- The key of a request is compared with the configured key in constant time: the time it takes does not depend on how many characters of a wrong key match, nor on its length. This applies wherever the server checks the key (the backend routes and the target guard).
- **BREAKING:** outside the test environment (`NODE_ENV=test`), the server does not start with a key shorter than 32 characters. The message names the setting, the required and the actual length (never the key) and how to generate one. Installations with a shorter key must set a new one, and their content source with it.
- Examples in the README and the documentation use a generated key instead of `secret`; the Docker Compose service and the image check use keys of sufficient length.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `backend-api-access`: the configured key must have at least 32 characters outside the test environment, and keys are compared in constant time.

## Impact

- `src/config/api-key.js` (length check at start), `src/middleware/auth.js` and `src/middleware/target.js` (one shared comparison).
- Unit tests for the length check and the comparison; existing tests keep `test-api-key` under `NODE_ENV=test`.
- `docker-compose.yml` (service with `NODE_ENV=production`), `docker/check-image.sh`, README, `documentation/getting-started.md`, `documentation/operators/settings.md`, `index.md`, `container.md`.
- Changelog: a breaking change with the migration (generate a key, set it in the server and in the content source).
