# Tasks

## 1. Audit workflow

- [x] 1.1 `security-audit.yml` with schedule, manual trigger and `workflow_call` (input `scope`), a server job (`npm audit --omit=dev --audit-level=high`, full audit as warning) and a documentation job (`npm audit --audit-level=high` in `documentation/`); both audits pass locally with 0 vulnerabilities, `actionlint` reports no errors in the workflow

## 2. Callers

- [x] 2.1 `test.yml` and `feature-test.yml` call the audit with scope `server`; `actionlint` passes for the changed lines and the audit check appears on the pull request
- [x] 2.2 `container-image.yml`: an audit job with scope `server`, and the image job `needs` it, so nothing is built or pushed on failure; `actionlint` passes
- [x] 2.3 `documentation.yml`: an audit job with scope `documentation`, and the build `needs` it; `actionlint` passes

## 3. Documentation

- [x] 3.1 Contributor documentation: CI table with `security-audit.yml` and `container-image.yml`, a paragraph on thresholds, scopes, the nightly run, failure notices and local commands; release steps in `CONTRIBUTING.md` name the gate; lint and unit tests pass

## 4. Checks

- [x] 4.1 `openspec validate ci-security-audit --strict` passes, and the checks of the pull request pass, including the audit

## Workflow follow-up

- Archive the change after the merge.
- Check the first nightly run on main, and with the next release tag that the audit job runs before the image job.
