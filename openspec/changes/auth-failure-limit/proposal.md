# Proposal

## Why

The backend API answers every request with a wrong key at once and without limit, so keys can be tried as fast as the network allows. A long key (see `api-key-hardening`) makes guessing impractical, but an unlimited stream of failed attempts also goes unnoticed and costs resources. Limiting failed attempts per client address stops that and makes attacks visible in the log.

## What Changes

- The server counts failed authentications at the backend API per client address. After `AUTH_FAILURE_LIMIT` failures (default 10) within `AUTH_FAILURE_WINDOW` seconds (default 60), that address is blocked for `AUTH_FAILURE_WINDOW` seconds: every backend request from it, with or without a valid key, is answered with 429 and `Retry-After`, without the key being checked. `AUTH_FAILURE_LIMIT=0` turns the limit off.
- Requests with a valid key are never counted; other addresses are not affected. Delivery, health and version endpoints are not limited.
- When an address is blocked, the server logs a warning with the address, once per block. The key sent is never logged.
- New setting `TRUST_PROXY`: which reverse proxies the server trusts to name the client address in `X-Forwarded-For` (off by default, so the address of the connection is used). Without it, a server behind a proxy would see all clients as the proxy and block them together.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `backend-api-access`: new requirements for the limit on failed authentication and for the client address behind a reverse proxy.

## Impact

- `src/middleware/auth.js` (check before the key comparison, counting after a failure), a small in-memory store in `src/middleware/` or `src/services/`, settings in `src/config.js` with validation at start, `trust proxy` in `src/server.js`.
- Unit tests for counting, blocking, expiry and the settings; a functional test for 429 and `Retry-After`.
- Operator documentation: settings, the checklist for a public server, and how to set `TRUST_PROXY` behind a proxy.
- No dependency is added. Several server instances count separately (horizontal scaling, #674 on the board, is out of scope).
