# Tasks

## 1. The page property

- [x] 1.1 Check `redirect` in `src/middleware/pages.js` as "The redirect property of a page" says (exactly one of `page`, `firstChild: true` and `url` with `http`/`https`, optional `status` in 301/302/303/307/308, no other properties), naming the location; refuse `type`, `data` and `slots` on a redirect page and skip the `default` type check for it; store and deliver it; verify with unit tests for each valid form and each rejection, and with a set whose `default` type requires a field
- [x] 1.2 Add `redirect` to the Page schema in `spec/feServerAPI.yaml`; verify with the OpenAPI functional test

## 2. Delivery

- [x] 2.1 Find the target in the page tree: the path of a page by id, the first child in menu order (the order of `menus.js`), following up to five steps and detecting loops; verify with unit tests for each scenario of "Finding the target" and "Redirect pages without a reachable target"
- [x] 2.2 Answer a resolved redirect page in `src/routers/pagesRouter.js` with the status and `Location` (keeping the query string), in HTML and JSON alike, and 404 with the page as context without a target; pages below it and access by id unchanged; verify with router unit tests
- [x] 2.3 Send `Cache-Control` with redirect answers as for pages, and keep them out of the page cache; verify with unit tests of the client cache middleware and the page cache middleware

## 3. Selections and search

- [x] 3.1 Leave redirect pages out of page selections by type (`src/services/content/selections.js` and the views that use them), and list one named by id with its own path; verify with unit tests
- [x] 3.2 Leave pages with `redirect` out of the search index, and remove their document when a page gains `redirect`; verify with unit tests of the document builder and the index updates

## 4. Integration

- [x] 4.1 Functional tests: a page redirect, an external redirect with 301, `firstChild` following a publish, a chain, a loop, a missing target, a page below a redirect page, JSON, the menu entry and `Cache-Control`
- [x] 4.2 Documentation: `documentation/publishers/pages.md` (new section "Redirect pages"), the content model if it lists page properties, CHANGELOG; grep for internal names
- [x] 4.3 All checks: unit, functional, lint, `openspec validate --all --strict`
