# Proposal

## Why

The backend API is served on the same address and port as the delivered pages, so anyone who can reach the site can reach the API, and the key is the only barrier. Only a content source needs the API. An installation should be able to make it unreachable for everyone else, without relying on a reverse proxy rule that is easy to get wrong.

## What Changes

- New setting `BACKEND_PORT` (with `BACKEND_HOST`, default `HOST`): when set, the server opens a second listener for the backend API. The backend API (`/api/v1/backend/…`) is then answered only there; on the public port its paths answer 404. The second listener serves the backend API and the health endpoint only. It can be bound to an internal interface, such as `BACKEND_HOST=127.0.0.1` or a private network address.
- New setting `BACKEND_ALLOWED_ADDRESSES`: comma-separated addresses and CIDR ranges (IPv4 and IPv6). When set, backend requests from other client addresses are answered with 403 before the key is checked. The client address follows `TRUST_PROXY` (from the change `auth-failure-limit`).
- Both settings are optional; without them the server behaves as today. Invalid values stop the server with a message that names the setting.
- Both listeners stop together on SIGTERM and SIGINT, within the existing time limit.
- Operator documentation: the two settings, the container setup with a second port, and how to restrict the backend at a reverse proxy instead.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `backend-api-access`: new requirements for a separate backend listener and for an address allowlist.

## Impact

- `src/server.js` (second listener, a guard in front of the routes that decides by the listener a request came in on), `src/config.js` and settings validation, `src/services/shutdown.js` (several servers), a small allowlist middleware using Node's `net.BlockList`.
- Unit tests for settings, the guard and the allowlist; functional tests with a backend port and an allowlist; the image check gets a run with a backend port.
- `documentation/operators/settings.md`, `index.md` (checklist), `container.md`, `running.md`.
- Depends on `TRUST_PROXY` from `auth-failure-limit`; the implementation follows after that change is implemented.
- No new dependency.
