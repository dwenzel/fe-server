# Design

## Context

- `src/config/api-key.js`: `apiKeyFrom(env)` returns `API_KEY` unless it is empty or blank; `apiKeyProblem(env)` names the missing key, except with `NODE_ENV=test`. `src/server.js` exits with status 1 on a problem.
- The key is compared in two places with `!==`: `src/middleware/auth.js` (`validateApiKey`, used by every backend router) and `src/middleware/target.js` (the target guard lets a write without the right key pass, so that the route refuses it).
- Tests run with `NODE_ENV=test` and the key `test-api-key` (12 characters): `tests/setup.js`, the CI workflows, `Dockerfile.test`, the test service of `docker-compose.yml`. The `api` service of `docker-compose.yml` runs with `NODE_ENV=production` and `test-api-key`; `docker/check-image.sh` starts the image with `image-check-key`.

## Goals / Non-Goals

**Goals:**
- No timing difference between wrong keys, whatever they share with the configured one.
- Keys that cannot be guessed, enforced at start.

**Non-Goals:**
- Several keys, key rotation, scopes or request signing.
- Rate limiting of failed attempts (#716) and network restrictions (#717).
- Checking the randomness of a key; only its length is checked.

## Decisions

### 1. Compare digests with `crypto.timingSafeEqual`
One function `apiKeyMatches(sent)` in `src/middleware/auth.js` hashes the sent and the configured key with SHA-256 and compares the two 32-byte digests with `crypto.timingSafeEqual`. Hashing first gives both sides the same length, so the length of the key sent is not revealed either, and `timingSafeEqual` does not throw. A missing header is hashed as an empty string, so it costs the same. `validateApiKey` and the target guard both use it.
*Alternative:* `timingSafeEqual` on the raw strings after a length check. Rejected: the early return on different lengths reveals the length of the key.
*Alternative:* HMAC with a random per-process secret. Equivalent for this purpose; SHA-256 is simpler.

### 2. Minimum length of 32 characters
32 characters cover `openssl rand -hex 16` (128 bits) and comfortably `openssl rand -hex 32` (256 bits), which the documentation recommends. The length is counted in characters of the key as configured (after the existing blank check, without trimming). The constant lives in `src/config/api-key.js`; it is not a setting.
*Alternative:* a warning instead of refusing to start. Rejected: a warning in a log is easily missed, and the server already refuses to start without a key.

### 3. Test environment stays exempt
With `NODE_ENV=test` neither a missing nor a short key stops the server, as today. The tests and CI keep `test-api-key`.

### 4. Message
`API_KEY: must have at least 32 characters, it has 12; generate one, for example with: openssl rand -hex 32`. The key itself is never logged.

## Risks / Trade-offs

- [Installations with a short key no longer start after the upgrade] → Breaking change in the changelog with the migration; the message says what to do. The content source must get the new key at the same time.
- [Constant-time comparison is not measurable in a unit test] → Unit tests check that the shared function is used in both places and that it hashes both sides; the guarantee comes from `timingSafeEqual`.

## Migration Plan

1. Generate a key (`openssl rand -hex 32`).
2. Set it as `API_KEY` of the server and in the content source (for example the publisher's target configuration).
3. Upgrade and restart.
Rollback: the previous version accepts the new key as well.
