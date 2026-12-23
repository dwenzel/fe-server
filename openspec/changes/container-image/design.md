# Design

## Context

- The current `Dockerfile` uses `node:24-alpine`, `npm install --production`, copies `src/` and a `templates/` directory, sets `API_KEY=test-api-key` and runs as root. `docker-compose.yml` and `docker-test.yml` build it for the functional tests in CI.
- `src/config.js` falls back to `test-api-key` when `API_KEY` is missing; `tests/setup.js` sets the key for unit tests, the CI workflows rely on the fallback.
- `src/services/logger.js` always adds two file transports under `<app>/logs`, creating the directory at import.
- `src/server.js` handles SIGTERM by closing the HTTP server and the repository, but never exits; with `TEST_RESET` an `fs.watch` keeps the event loop alive (board #689).
- Content lives in `CONTENT_DATABASE` (SQLite), files in `FILES_DIRECTORY` (default next to the database). The set comes from `TEMPLATE_SET` and `TEMPLATE_BUNDLE`; when `TEMPLATE_SET` is empty, the server's default set applies. The public health endpoint is `/api/v1/health`.
- The engines field allows Node `^22.13.0 || >=24.0.0`; `node:sqlite` is built in.

## Goals / Non-Goals

**Goals:**
- A small, reproducible image that runs unchanged in Docker, Compose and Kubernetes.
- Safe defaults: no secret in the image, no root, no data in the container layer.
- A clean stop within the runtime's default timeout.

**Non-Goals:**
- Images for commits on main, or signed images and SBOMs (possible later).
- A Compose or Helm setup for production; the documentation shows a minimal `docker run` and a Compose snippet.
- Several server processes per container (horizontal scaling is #674).

## Decisions

### 1. Base image and build
Multi-stage build on `node:24-bookworm-slim` (Debian): a build stage runs `npm ci --omit=dev`, the final stage copies `node_modules`, `src/` and `package.json` only. Debian rather than Alpine, because native modules and the SQLite build inside Node behave the same as in CI, and arm64 images are available.
*Alternative:* `node:24-alpine` (smaller). Rejected for now; size is checked in CI and can be revisited.

### 2. Paths and environment defaults
`ENV CONTENT_DATABASE=/data/content.sqlite`, `FILES_DIRECTORY=/data/files`, `PORT=8080`, `NODE_ENV=production`. `/data` is a `VOLUME` owned by the user `node` (uid 1000, present in the official image). An entrypoint script sets `TEMPLATE_SET=/srv/set` and `TEMPLATE_BUNDLE=/srv/bundle` only if they are not set and `/srv/set/template-set.json` (or `/srv/bundle`) exists, so a container without a set starts with the default set instead of failing on a missing directory. It then `exec`s Node, so signals reach the server directly.
*Alternative:* `tini` as init. Not needed while Node is PID 1 with its own signal handlers and no child processes; `docker run --init` remains possible.

### 3. Health check
`HEALTHCHECK` runs `node -e` with `fetch('http://127.0.0.1:' + PORT + '/api/v1/health')`, exiting 0 on status 200; no curl in the image. Interval 30 s, timeout 3 s, start period 20 s (set activation can take a while on large sets).

### 4. Stopping
One shutdown function for SIGTERM and SIGINT: stop the page-cache sweeps and file watchers, `server.close()`, `server.closeIdleConnections()`, wait for open requests up to 8 s, then `closeAllConnections()`, close the repository and `process.exit(0)`. A second signal exits immediately with status 1. The search worker of a later change hooks in here.

### 5. API key
`config.api.key` reads `API_KEY` without a default. At start, the server refuses to run without a key unless `NODE_ENV=test`, naming the setting. CI workflows, `docker-compose.yml` and `Dockerfile.test` set `API_KEY` explicitly.

### 6. Logging
Console transport always; file transports only when `LOG_DIRECTORY` is set (created if missing). The `logs/` directory is no longer created at import. `LOG_FORMAT=json` keeps working for the console, so log collectors can parse container output.

### 7. Publishing
Workflow `container-image.yml`, triggered by tags matching `[0-9]+.[0-9]+.[0-9]+`: checkout, QEMU, Buildx, login to GHCR with `GITHUB_TOKEN` (`permissions: packages: write, contents: read`), `docker/metadata-action` for the three tags, `docker/build-push-action` for `linux/amd64,linux/arm64` with OCI labels (source, version, licence). Before pushing, the amd64 image is started with a test key and the health endpoint is checked. The first push creates the package; its visibility has to be set to public once in GitHub by the owner.

## Risks / Trade-offs

- [Existing installations rely on the key fallback] → BREAKING note in the changelog and release notes; the error message names `API_KEY`.
- [Existing installations read `logs/*.log`] → BREAKING note; set `LOG_DIRECTORY` to keep them.
- [arm64 builds under QEMU are slow] → only on release tags; `npm ci` is the slow step and runs once per platform.
- [Volume permissions on bind mounts owned by another uid] → documented: the directory must be writable by uid 1000, or run with `--user`.
- [The package starts private on GHCR] → one manual step for the owner, documented in the tasks.

## Migration Plan

- Release with the next version; the changelog lists the two breaking changes.
- Operators of a bare Node installation set `API_KEY` (they already must for any real use) and, if wanted, `LOG_DIRECTORY`.
- Rollback: the previous release's behaviour is available by pinning the older version.
