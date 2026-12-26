# Tasks

## 1. Option and breadcrumb entries

- [ ] 1.1 Accept the breadcrumb option `hidden` (`show`, `skip`) in `src/services/templates/menus.js` and refuse other values and other kinds; verify with unit tests of the menu check for the scenarios of the template-deployment spec.
- [ ] 1.2 With `hidden: skip`, leave hidden pages out of the breadcrumb after the start page and `fromLevel` are applied; number `level` over the shown entries; no current mark when the current page is skipped. Verify with unit tests in `tests/unit/services/templates/menus.test.js` for every scenario of the template-rendering spec, and a functional test with the example set.

## 2. Documentation and release notes

- [ ] 2.1 Document the option in `documentation/templates/menus.md` (options table and the text on hidden pages) and add a CHANGELOG entry. Verify: unit tests, lint, functional tests and `openspec validate --all --strict` pass.

## Workflow follow-up

- After the merge: archive on main. For the test project: declare `hidden: skip` on the set's breadcrumb and compare breadcrumbs with the CMS on pages below hidden pages.
