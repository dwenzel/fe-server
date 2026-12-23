# Proposal

## Why

Operators should be able to run a released Fortlet server without a Node setup of their own: pull an image, give it a template set, a data volume and its settings. The Dockerfile in the repository predates SQLite storage, template sets, files and the page cache; it bakes in a test API key, runs as root, keeps data inside the container and is not published. The server itself also falls back to a well-known API key when none is configured, writes log files into its own directory, and does not exit on SIGTERM, which makes every container stop wait for a forced kill.

## What Changes

- A container image `ghcr.io/dwenzel/fortlet-server` for linux/amd64 and linux/arm64, built from a release tag and published with the tags `<major>.<minor>.<patch>`, `<major>.<minor>` and `latest`. Nothing is published for commits on main.
- The image runs as an unprivileged user, keeps content and files in a `/data` volume, and expects the template set at `/srv/set` (and its bundle at `/srv/bundle` when used), either mounted or copied in by a derived image `FROM` it. All settings are environment variables, as for the server.
- The image declares a health check against the public health endpoint.
- **BREAKING:** the server no longer falls back to a built-in API key. Outside the test environment it does not start without `API_KEY`.
- The server exits on SIGTERM and SIGINT after finishing requests in flight, within a bounded time.
- **BREAKING:** log files are written only when a log directory is configured; by default the server logs to standard output only, as containers expect.

## Capabilities

### New Capabilities
- `container-image`: what operators can rely on when running the published image: tags and platforms, volumes and paths, settings, user, health check, stopping, and logging.

### Modified Capabilities
- `backend-api-access`: the API key must be configured; no built-in default outside tests.

## Impact

- `Dockerfile` rewritten (multi-stage, production dependencies only, non-root user, `/data`, `/srv/set`, health check); `.dockerignore`.
- New GitHub Actions workflow to build and push the image on release tags (Buildx, QEMU for arm64, `GITHUB_TOKEN` with `packages: write`); the existing Docker test workflow builds the new image.
- `src/config.js`: no default key; `src/server.js`: shutdown on signals; `src/services/logger.js`: file transports only with `LOG_DIRECTORY`.
- CI workflows and Docker Compose set `API_KEY` explicitly.
- Operator documentation: running the image, mounting or deriving the set, volumes, settings, upgrades.
- Existing installations without `API_KEY` must set one; installations that read `logs/*.log` must set `LOG_DIRECTORY`.
