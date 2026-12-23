# Tasks

## 1. Server behaviour

- [x] 1.1 No default API key: `config.api.key` without fallback; the server refuses to start outside `NODE_ENV=test` without `API_KEY`, naming the setting; CI workflows, `docker-compose.yml` and `Dockerfile.test` set `API_KEY`; unit test for the start check, all existing tests pass
- [x] 1.2 Shutdown on SIGTERM and SIGINT: close watchers and timers, stop accepting connections, finish requests in flight up to 8 s, close remaining connections and the repository, exit 0; second signal exits 1; functional test that starts the server as a child process, keeps a slow request open, sends SIGTERM, and checks the answer and the exit within 10 s (fixes #689)
- [x] 1.3 Logging: file transports only with `LOG_DIRECTORY`, no `logs/` directory created otherwise; unit test for both cases; README and operator docs updated

## 2. Image

- [x] 2.1 Multi-stage `Dockerfile` on `node:24-bookworm-slim` with production dependencies only, `src/` and `package.json`, user `node`, `/data` volume, environment defaults, `EXPOSE 8080`, and a `.dockerignore`; `docker build` succeeds and the image size is reported in the PR
- [x] 2.2 Entrypoint: sets `TEMPLATE_SET`/`TEMPLATE_BUNDLE` to `/srv/set`/`/srv/bundle` only when present and not configured, then `exec`s Node; verified by starting a container without a set (default set) and with a mounted example set (`examples/example-set` activated)
- [x] 2.3 Health check with `node -e` and `fetch`; verified by `docker inspect` showing `healthy` after start
- [ ] 2.4 Container checks in the Docker test workflow: build the new image, start it without `API_KEY` (fails, names the setting), with a key and a mounted example set (healthy, a page published through the API is delivered, data written under `/data`), `docker stop` returns well within 10 s, the process user is not root

## 3. Publishing

- [ ] 3.1 Workflow `container-image.yml` on release tags: QEMU, Buildx, GHCR login with `GITHUB_TOKEN`, metadata for `<version>`, `<major>.<minor>`, `latest`, build and push for linux/amd64 and linux/arm64 after a health check of the amd64 image; `actionlint` passes
- [ ] 3.2 Operator documentation: pulling and running the image, mounting the set or deriving an image (`FROM ghcr.io/dwenzel/fortlet-server:<version>` with `COPY set /srv/set`), `/data` and permissions, settings, health, stopping, logs, upgrades; README Docker section and the package scripts `docker:build`/`docker:run` updated; documentation build passes in CI
- [ ] 3.3 Changelog entry with the two breaking changes (API key required, log files opt-in)

## 4. Checks

- [ ] 4.1 All unit and functional tests, ESLint and `openspec validate --all --strict` pass

## Workflow follow-up

- Archive the change after the merge.
- With the next release tag: check the workflow run, then set the GHCR package `fortlet-server` to public (owner, once) and pull the image on both platforms.
- Close #672 and #689 on the board.
