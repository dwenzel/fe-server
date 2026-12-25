# Contributing

This document describes how the repository is organised and how changes get
from an idea into a release.

## Development environment

Node.js must not run on the host. All `node`, `npm` and `npx` commands run in
the `node` service of the DDEV project:

```bash
ddev start
ddev exec -s node npm ci
ddev exec -s node npm run lint
ddev exec -s node npm run test:unit
ddev exec -s node npm run test:functional   # needs a server running in the same container
ddev exec -s node npx @fission-ai/openspec validate --all --strict
```

The server requires Node.js 22.13 or later (`^22.13.0 || >=24.0.0`).

Larger changes are planned as OpenSpec changes in `openspec/changes/` and
archived into `openspec/specs/` when they are done.

## Branching model

The repository follows a branching model adapted from GitLab Flow.

### main

* `main` contains the current development.
* `main` is protected. Changes are integrated only through pull requests,
  after the automated checks have passed.
* There are no `develop` or `release/*` branches.

### Support branches

If an older major version needs fixes after a new major version has been
released, a support branch is created from the last tag of that version:

```
support/{major}.x        e.g. support/1.x
```

* Fixes for an older major version are merged into its support branch through
  pull requests.
* Support branches are protected like `main`.

### Feature branches

All work happens in feature branches. If a change has a GitHub issue, name the
branch after it:

```
feature/{issue-number}-{title-in-kebab-case}
feature/{title-in-kebab-case}        # if there is no issue
```

Examples: `feature/12-sqlite-storage`, `feature/publication-batches`

* Branch from `main`, or from `support/{major}.x` if the change only concerns
  an older major version.
* Branch names consist of lowercase alphanumeric characters and `-`. Other
  characters are not allowed, apart from the `/` after the prefix.
* The prefixes `environment/`, `hotfix/` and `renovate/` and the names `live`,
  `production`, `pre-production`, `staging`, `integration`, `hardening` and
  `acceptance` are reserved.

Branches that are no longer maintained but should not be lost are kept as tags
under `archive/` (for example `archive/develop`).

## Workflow

1. Create or pick a GitHub issue, if the change needs one.
2. Create a feature branch from the target branch.
3. Make the change, including tests. Do not edit `CHANGELOG.md`; propose
   the entry in the pull request description instead (see the release steps
   below). A change of the API updates `spec/feServerAPI.yaml`.
4. Run tests and linters locally. CI runs the checks for every pull request
   into `main` or a support branch, and for every push to them.
5. Open a pull request into the target branch and reference the issue, if
   there is one (`Closes #12`).
6. The pull request is merged after the checks have passed and it has been
   reviewed.
7. Delete the feature branch after merging.

## Commit messages

Commit messages are short and start with one of these tags:

`[FEATURE]` `[TASK]` `[BUGFIX]` `[DOC]` `[CI]` `[DDEV]` `[SECURITY]` `[RELEASE]` `[WIP]` `[DRAFT]`

Example: `[BUGFIX] Keep the order of slot entries after removing a reference`

`[WIP]` and `[DRAFT]` commits are not merged into `main` or a support branch.

## Releases

* Only tags are released. Tags follow [Semantic Versioning](https://semver.org/)
  without prefix (e.g. `0.1.0`).
* While the version is `0.x`, a new minor version may contain breaking changes;
  patch versions do not.
* Release steps:
  1. In a feature branch, add the section of the new version to
     `CHANGELOG.md` with the entries proposed in the descriptions of the
     merged pull requests, and set the version in `package.json`. Merge it
     through a pull request (commit tag `[RELEASE]`). Collecting the entries
     at release time avoids conflicts between pull requests that are open at
     the same time.
  2. Tag the merge commit on `main` or on the support branch. The image is
     published only if the security audit of the dependencies, the image
     check and the vulnerability scan of the image pass
     (`docker/scan-image.sh`; see the contributor documentation for what to
     do after a finding).
