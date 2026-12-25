# Design

## Context

- Every backend router uses `validateApiKey` from `src/middleware/auth.js`; the target guard lets requests without a valid key pass to it. The template-set router uses it for `POST /activate`. So `validateApiKey` is the one place where a failed authentication is decided.
- The server runs in one process; settings come from the environment and are checked at start (`src/server.js` exits with status 1 and a message).
- `trust proxy` is not set, so `req.ip` is the address of the connection. Installations often run behind a reverse proxy.

## Goals / Non-Goals

**Goals:**
- Bound the number of keys one address can try, with no effect on a correctly configured source.
- No new runtime dependency.

**Non-Goals:**
- A shared count across several instances (#674).
- Rate limiting of valid requests or of public endpoints.
- Blocking by anything other than the client address.

## Decisions

### 1. Fixed window per address, then a block
An in-memory `Map` from address to `{ failures, windowStart, blockedUntil }`. A failure starts a window if none is running, increments the count, and at the limit sets `blockedUntil = now + window`. The check before the comparison answers 429 with `Retry-After` (seconds until `blockedUntil`, rounded up) while blocked. Entries whose window and block have passed are removed when touched and by a sweep at most once per window; the map is capped (10,000 addresses, oldest removed first) so that a flood from many addresses cannot exhaust memory.
*Alternative:* `express-rate-limit`. Rejected: a dependency for about 60 lines, and it counts requests rather than failures without extra configuration.
*Alternative:* a sliding window or growing delays. Rejected for now: a fixed window is predictable and enough with a 32-character key.

### 2. Blocked means blocked, also with the right key
While blocked, the key is not compared. Otherwise the answer (200 or 429) would tell an attacker which of the keys tried after the limit is right. A source at the same address as an attacker is blocked with it; this is rare, and documented.

### 3. Counting in `validateApiKey`
`validateApiKey` asks the limiter before comparing and reports a failure after. The target guard does not count: it passes such requests to the route, which counts them once.

### 4. `TRUST_PROXY`
Passed to Express's `trust proxy`: `true`/`false`, a number of hops, or a comma-separated list of addresses or CIDR ranges (Express accepts these forms). Validated at start; anything else stops the server. Default off.

### 5. Settings
`AUTH_FAILURE_LIMIT` (integer ≥ 0, default 10; 0 = off) and `AUTH_FAILURE_WINDOW` (integer seconds ≥ 1, default 60). Invalid values stop the server with a message naming the setting.

## Risks / Trade-offs

- [A misconfigured source with a wrong key blocks itself] → After the window it may try again; the 401 answers and the warning in the log say why.
- [Behind a proxy without `TRUST_PROXY`, all clients share the proxy's address, and one attacker blocks the source] → The operator documentation says to set `TRUST_PROXY`; the warning in the log names the address, so the proxy's address there is a hint.
- [A wrongly trusted `X-Forwarded-For` lets an attacker choose its address and escape the limit] → Default off; the documentation recommends naming the proxy's address rather than `true`.
- [Counts are lost on restart] → Acceptable; a restart is not something an attacker controls.
