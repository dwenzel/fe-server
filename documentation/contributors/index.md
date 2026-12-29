# Development

[CONTRIBUTING.md](https://github.com/dwenzel/fe-server/blob/main/CONTRIBUTING.md) describes branches, commit messages, pull requests and releases. This page describes the project and its tests.

## Requirements

Node.js 22.18 or later (`^22.18.0 || >=24.11.0`), or Docker. The server itself runs on Node.js 22.13 and later; the tests need the newer versions, because Babel 8, which Jest uses to load the code, requires them. The commands below are given as they run with Node.js. If Node.js does not run on your host, run them in a container, such as the `node` service of a DDEV project:

```bash
ddev exec -s node npm ci
```

## Repository

| Path | Content |
|---|---|
| `src/` | the server |
| `templates/` | default template set |
| `examples/example-set/` | example set; the functional tests run with it |
| `spec/feServerAPI.yaml` | OpenAPI document |
| `openspec/specs/` | requirements per capability: what the server is meant to do |
| `openspec/changes/` | planned changes; finished ones in `archive/` |
| `tests/unit/`, `tests/functional/` | tests |
| `tests/fixtures/` | test data and helpers |
| `bench/` | measurements |
| `documentation/` | this documentation |

Larger changes are planned as OpenSpec changes before they are implemented. The design documents of the archived changes record why things are as they are.

## Running

```bash
npm ci
TEMPLATE_SET=examples/example-set npm run dev
```

`npm run dev` restarts the server when a source file changes. Without `TEMPLATE_SET`, the default set is active, which has no item types.

## Linting and unit tests

```bash
npm run lint
npm run test:unit
```

## Functional tests

The functional tests send requests to a running server. Start one for them, with the settings they expect:

```bash
TEST_RESET=true \
TEMPLATE_SET=examples/example-set \
TARGET_NAME=functional-tests \
ENDPOINTS='probe=http://localhost:8099/data?source=probe,jobs=http://localhost:8099/data?source=jobs' \
ENDPOINT_CACHE_LIFETIME=1 \
npm start
```

Then, in another terminal:

```bash
npm run test:functional -- --runInBand
```

- The tests **clear all content** of the server. Never start a server that holds content you need with `TEST_RESET=true`.
- Server and tests need to run in the same directory, since the [reset](/testing/test-isolation) uses a file in `data/`.
- `--runInBand` runs the test files one after the other. They share one server and would disturb each other.
- `API_URL` and `API_KEY` name another address or key; the defaults are `http://localhost:8080` and `test-api-key`.

A single file:

```bash
npx jest --config=jest.config.cjs tests/functional/menus.test.js
```

`npm run test:coverage` writes a coverage report to `.build/reports/coverage/`. `make help` lists shortcuts, including those for tests in Docker containers.

## Continuous integration

| Workflow | Runs |
|---|---|
| `test.yml` | security audit, unit and functional tests with coverage |
| `test-matrix.yml` | both on Node.js 22 and 24 |
| `docker-test.yml` | tests in Docker containers |
| `feature-test.yml` | security audit and quick test of pushed feature branches |
| `security-audit.yml` | `npm audit` of the server and of this site, and a vulnerability scan of the latest published image: nightly, by hand, and the audits as part of the other workflows |
| `container-image.yml` | for a release tag: security audit, then build, check, vulnerability scan and publication of the image |
| `documentation.yml` | security audit, build of this site; publication from `main` |

The security audit of the server fails on vulnerabilities of severity high or critical in runtime dependencies (`npm audit --omit=dev --audit-level=high`). Vulnerabilities of lower severity and those in dev dependencies are reported in the log without failing. The audit of this site fails on high or critical vulnerabilities in any of its dependencies (`npm audit --audit-level=high` in `documentation/`), since they all build the published site. The test workflows and the image audit the server, the documentation workflow audits the site, and the nightly run audits both. It finds vulnerabilities that become known after a change was merged; GitHub sends its failure notice to the person who last changed the schedule in `security-audit.yml`. A failing audit blocks the release image or the publication of the site: nothing is pushed until the dependency is updated. Run it locally with `npm audit --omit=dev --audit-level=high`, and in `documentation/` with `npm audit --audit-level=high`.

### Vulnerability scan of the image

`docker/scan-image.sh <image>` scans a container image with [Trivy](https://trivy.dev), run as a container image pinned by version and digest. It fails on vulnerabilities of severity high or critical that have a fixed version, in Debian packages and in Node.js packages of the image; then it lists all known vulnerabilities without failing. The release workflow scans the amd64 image after `docker/check-image.sh` and before the login to the registry, so a failing scan publishes nothing; the arm64 image is built from the same base and lockfile and is not scanned separately. The nightly run scans `ghcr.io/dwenzel/fortlet-server:latest`. Run it locally on an image you built:

```bash
docker build -t fortlet-server:check .
docker/scan-image.sh fortlet-server:check
```

After a finding:

- In a Node.js package of the server: update the dependency, or pin a fixed version in `overrides`, as for a failing audit.
- In the base image: rebuild. Debian and Node.js images are rebuilt with fixes; a new release, or a patch release of the current version, picks them up. When the nightly scan fails on the latest release, make a patch release.
- When no fix applies to Fortlet, such as a vulnerable function the server never reaches: add the id to `.trivyignore`, with a comment giving the reason, who decided, and a date by which to look again. Remove the entry by that date or renew it with a new reason.

The scanner is pinned in `docker/scan-image.sh`. Dependabot does not update it: to update, take the new version's digest (`docker buildx imagetools inspect aquasec/trivy:<version>`), change both in the script, and run the scan locally.

### Dependency updates

Dependabot (`.github/dependabot.yml`) proposes updates as pull requests into `main` for the server, this site and the GitHub Actions of the workflows:

- Security updates as soon as an advisory is known, minor and patch versions grouped per directory.
- Version updates weekly on Monday, minor and patch versions in one pull request per directory, major versions one by one, except the `@babel/*` packages, which only work at the same major version and come together. A release is proposed only once it is 7 days old.

Update pull requests run the same checks as any other and are reviewed and merged like them. A major version may need changes in the code; then the change is made on the update's branch or in a pull request of its own that replaces it. The `overrides` in `package.json` and `documentation/package.json` pin versions of indirect dependencies to fix known vulnerabilities; Dependabot does not change them. Remove an override once the packages that depend on it require a fixed version themselves.

## Measurements

The scripts in `bench/` measure what a request costs for sites of growing size. They write their databases to `data/bench/` and remove them afterwards.

| Script | Measures |
|---|---|
| `node --expose-gc bench/menus.mjs [pages …]` | computing and rendering menus, with and without the page tree cache |
| `node bench/sync.mjs [pages]` | page requests, idle and while pages are being published |
| `node bench/selections.mjs [pages …]` | resolving a page selection |

## Changing the API

A change of the API updates `spec/feServerAPI.yaml` and the pages of this documentation that describe it.

## This documentation

The pages are Markdown files in `documentation/`, built into a site with [VitePress](https://vitepress.dev). The build has its own `package.json`, so that the server does not depend on it:

```bash
cd documentation
npm ci
npm run build
npm run preview
```

The build fails on links to pages that do not exist. A new page also needs an entry in the sidebar, in `documentation/.vitepress/config.mjs`.
