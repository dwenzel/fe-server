# Design

## Context

- One Express app, started with `app.listen(PORT, HOST)` in `src/server.js`. Backend routes are mounted in several places: `/api/v1/backend/template-set`, `/files` and `/search` in `src/server.js`, `pages`, `items`, `batch` and others inside the API router under `/backend`.
- `createShutdown` in `src/services/shutdown.js` takes one HTTP server and closes it, its idle and, after the grace time, all its connections.
- The image declares a health check on the public port; `docker/check-image.sh` checks the image as an operator runs it.
- The change `auth-failure-limit` adds `TRUST_PROXY`, which sets `req.ip`.

## Goals / Non-Goals

**Goals:**
- An operator can make the backend API unreachable from the public network with server settings alone.
- No change for installations that set neither setting.

**Non-Goals:**
- TLS or mutual TLS in the server; that stays with a reverse proxy.
- Separate keys or settings per listener.
- Restricting public endpoints.

## Decisions

### 1. One app, two listeners, a guard by local port
The same app is passed to a second `http.createServer` listening on `BACKEND_PORT`. A guard mounted first decides by `req.socket.localPort` (the listener a request came in on, which a client cannot forge): on the public port, paths under `/api/v1/backend` answer 404; on the backend port, everything but `/api/v1/backend` and the health endpoint answers 404. Mounting the guard once in front of all routes covers every backend route, wherever it is mounted.
*Alternative:* a second Express app holding only the backend routes. Rejected: the routes are mounted in several places, and two apps would need the shared state wired twice.
*Alternative:* decide by the `Host` header. Rejected: the client chooses it.

### 2. Allowlist with `net.BlockList`
Entries are parsed into a `net.BlockList` (`addAddress` / `addSubnet`, IPv4 and IPv6). IPv4-mapped IPv6 addresses (`::ffff:a.b.c.d`) are checked as IPv4. The middleware runs before the target guard and `validateApiKey`, so that a refused address is not counted as a failed authentication and learns nothing about the key. It answers 403 with a short error; it logs at debug level only, as such requests can be frequent.
*Alternative:* a CIDR library. Rejected: `net.BlockList` is built in.

### 3. Both can be combined
`BACKEND_PORT` limits where the API can be reached at network level; `BACKEND_ALLOWED_ADDRESSES` limits who. Either works without the other.

### 4. Shutdown of several servers
`createShutdown` accepts a list of servers and runs the same steps on each in parallel; the storage is closed after all are closed. The bounded time stays the same.

### 5. Validation
`BACKEND_PORT`: integer 1–65535, not equal to `PORT` (also on another host: the guard tells the listeners apart by their local port). `BACKEND_HOST` only with `BACKEND_PORT`. `BACKEND_HOST`: any value `listen` accepts; a failure to listen stops the server with a message naming it. `BACKEND_ALLOWED_ADDRESSES`: every entry a valid address or CIDR range.

## Risks / Trade-offs

- [An operator sets `BACKEND_PORT` but the source still uses the public port] → It gets 404 and nothing is written; the documentation and the changelog say to change the source's address together with the setting.
- [Behind a proxy without `TRUST_PROXY`, the allowlist sees the proxy's address] → Documented; with a proxy, `BACKEND_PORT` or a proxy rule is the better tool.
- [The container health check only covers the public port] → Acceptable: both listeners belong to one process; the image check verifies the backend port separately.

## Migration Plan

Optional settings; nothing to migrate. To adopt: set `BACKEND_PORT` (and `BACKEND_HOST`), publish the port only on the internal network, point the content source at it, restart.
