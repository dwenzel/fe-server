# Tasks

## 1. Settings

- [ ] 1.1 `BACKEND_PORT`, `BACKEND_HOST` and `BACKEND_ALLOWED_ADDRESSES` read and validated at start (port range, same port and host, every allowlist entry); invalid values stop the server and name the setting; unit tests for defaults, valid and invalid values

## 2. Separate backend listener

- [ ] 2.1 Guard by `req.socket.localPort` mounted before all routes; second listener on `BACKEND_PORT`; unit tests for the guard (backend path on the public port, delivery and health on the backend port)
- [ ] 2.2 `createShutdown` closes several servers; its unit tests cover two servers with a request in flight on each
- [ ] 2.3 Functional test with `BACKEND_PORT`: a page created on the backend port is delivered on the public port, backend paths on the public port answer 404, health answers on both, SIGTERM ends the process with status 0 within 10 s
- [ ] 2.4 `docker/check-image.sh`: a run with `BACKEND_PORT`, publishing only the backend port to the host for the write and the public port for the read; the Docker test workflow passes
- [ ] 2.5 Documentation: settings, `container.md` (second port, publish it only internally), `running.md`, the checklist in `index.md`, and an example of restricting `/api/v1/backend/` at a reverse proxy; the documentation build passes in CI

## 3. Address allowlist

- [ ] 3.1 Allowlist middleware with `net.BlockList` before the target guard and the key check, IPv4-mapped IPv6 handled; unit tests for allowed and refused addresses, IPv6, mapped IPv4, and that a refused request is not counted as a failed authentication
- [ ] 3.2 Functional test with `BACKEND_ALLOWED_ADDRESSES` that excludes the test client: backend requests answer 403, delivered pages and health answer as usual
- [ ] 3.3 Documentation of `BACKEND_ALLOWED_ADDRESSES` and its relation to `TRUST_PROXY`; the documentation build passes in CI

## 4. Checks

- [ ] 4.1 All unit and functional tests, ESLint and `openspec validate backend-network-restriction --strict` pass; the pull request proposes a changelog entry

## Workflow follow-up

- Implement after `auth-failure-limit` is implemented (it adds `TRUST_PROXY`).
- Archive the change after the implementation is merged (straight to main).
- Move #717 to done on the board.
