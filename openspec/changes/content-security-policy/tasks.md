# Tasks

## 1. Settings and manifest

- [x] 1.1 Settings `CONTENT_SECURITY_POLICY` (off, report-only default, enforce) and `CSP_REPORT_URI` in `src/config/`, refusal to start with an invalid value; document them in `documentation/operators/settings.md` and the security headers section of `documentation/operators/running.md`. Verify with unit tests of the config module and a start test with an invalid value.
- [x] 1.2 Check `contentSecurityPolicy` in the manifest (directive names, lists of non-empty strings, no `;`, `,` or line breaks, no reporting directives); document it in `documentation/templates/index.md`. Verify with unit tests in `tests/unit/services/templates/template-set.test.js` for the scenarios of the spec.

## 2. Policy of rendered pages

- [x] 2.1 A module that finds the inline scripts of rendered HTML and builds the policy (set directives, hashes in `script-src`, created from `default-src` when missing, report target). Verify with unit tests, including hashes checked against browser-computed values for scripts with leading newlines, `<!--`, non-ASCII text and JSON-LD.
- [x] 2.2 Send the policy with rendered pages and error pages, in the header the mode chooses; keep the policy with the page cache entry and send it for cached pages and compressed copies. Verify with functional tests: policy present for a set with a policy, absent without one, same hashes from the cache, header names per mode, no policy on JSON answers.

## 3. Policy of managed files

- [x] 3.1 Send the enforced SVG policy with managed SVG files in every mode, and the file policy with other `/files/...` answers in the chosen mode; document it in the files section of the operator documentation. Verify with a functional test for an uploaded SVG and PNG in each mode.

## 4. Example set and release notes

- [x] 4.1 Declare a policy in the example set that its pages pass (no violation in report-only mode); add a CHANGELOG entry (Unreleased: Added, with the recommendation to move to `enforce`). Verify: unit tests, lint, functional tests, image checks and `openspec validate --all --strict` pass.

## Workflow follow-up

- After the merge: archive on main. For the test project: declare the set's policy from its scripts and embeds, run in report-only mode, collect violations, then decide on enforce.
