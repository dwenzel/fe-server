# Proposal

## Why

No CI workflow checked the dependencies for known vulnerabilities, and none ran on a schedule. A release image could be published with a runtime dependency that has a known high or critical vulnerability, and an advisory published after a merge was only found by chance.

## What Changes

- The dependencies of the server are audited nightly, by hand, for every push and pull request, and for every release tag before the image is built.
- An image is published for a release tag only if the audit finds no vulnerability of severity high or critical in the server's runtime dependencies. Lower severities and dev dependencies are reported without blocking.
- The dependencies of the documentation site are audited nightly and before the site is built and published; high or critical vulnerabilities block its publication.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `container-image`: a new requirement that no image is published for a release tag while the runtime dependencies have known vulnerabilities of severity high or critical.

## Impact

- New workflow `.github/workflows/security-audit.yml` (schedule, manual start, reusable with a scope `server`, `documentation` or `all`).
- `test.yml`, `feature-test.yml` and `container-image.yml` call it for the server; `documentation.yml` for the site. The image job and the site build wait for it.
- Contributor documentation (CI table, audit rules) and the release steps in `CONTRIBUTING.md`.
- A new high or critical advisory makes the audit check fail for every pull request until the dependency is updated, and blocks a release until then.
