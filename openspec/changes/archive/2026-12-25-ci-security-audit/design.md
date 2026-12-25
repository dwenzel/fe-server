# Design

## Context

- Workflows run on pushes and pull requests (`test.yml`, `test-matrix.yml`, `docker-test.yml`), on pushes to `feature/**` (`feature-test.yml`), on release tags (`container-image.yml`) and on changes of `documentation/` (`documentation.yml`). None ran on a schedule.
- The server and the documentation site have separate `package-lock.json` files. All dependencies of the site are dev dependencies (VitePress); it is built into static files.
- `npm audit` reads `package-lock.json` and asks the registry; it needs no installed packages and exits non-zero when a finding reaches `--audit-level`.

## Goals / Non-Goals

**Goals:**
- One place that defines how dependencies are audited, used by every workflow that tests, builds or publishes.
- A nightly run that finds advisories published after a merge.

**Non-Goals:**
- Updating dependencies automatically (Dependabot) and scanning the image's operating-system packages; both are separate tasks.
- Auditing the optional template engines in `engines/`, which projects install themselves.

## Decisions

### 1. One reusable workflow with a scope
`security-audit.yml` has a schedule, a manual trigger and `workflow_call` with an input `scope` (`server`, `documentation`, `all`; default `all`). Scheduled and manual runs audit both. Server workflows pass `server`, the documentation workflow passes `documentation`, so a vulnerability in one does not block publication of the other.
*Alternative:* an `npm audit` step copied into each workflow. Rejected: the rules would drift apart.

### 2. Thresholds
Server: `npm audit --omit=dev --audit-level=high` fails; a full `npm audit` is reported as a warning. Only runtime dependencies reach the image, and moderate or low findings are often not reachable; blocking on them would stop releases without benefit.
Site: `npm audit --audit-level=high` over all dependencies, since they all take part in building the published site.
*Alternative:* `--audit-level=moderate`. Rejected for now; can be tightened later.

### 3. Gating
In `container-image.yml` the image job `needs` the audit job, so nothing is built or pushed when it fails. In `documentation.yml` the build waits for it, and the deploy waits for the build. In the test workflows the audit runs in parallel as its own check.

## Risks / Trade-offs

- [A new advisory fails every pull request, also unrelated ones] → Intended: it is visible at once. The fix is a dependency update or an `overrides` entry, as already done for `glob`.
- [The registry is unavailable] → The audit fails and the release waits; it can be re-run.
- [Failure notices of the nightly run go to the person who last changed the schedule line] → Documented in the contributor documentation.
