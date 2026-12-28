# Tasks

## 1. Declarations

- [x] 1.1 Manifest schema: `views` with `selection`, `locale`, `parameters`, `entries`, `answer`; JSON and YAML; unit tests
- [x] 1.2 Checks at activation (names, selection checks reused, parameter bindings and value maps against the defined types, entry options with the rules of selection bindings, answer key collisions, shared paths, limit against the maximum); each problem names view and option; unit tests
- [x] 1.3 Setting `VIEW_MAX_ITEMS`: the maximum number of items of a view answer (default 2000), checked against each view's `limit` at activation; settings documentation

## 2. Answers

- [x] 2.1 Build the selection of a request from the view and its parameters (types, filters, limit, offset, locale, ignored parameters, value maps); 400 naming the parameter; unit tests
- [x] 2.2 Resolve it with the existing selection resolution, with the view's limit in place of the public query's maximum; total of matches; unit tests
- [x] 2.3 Shape entries with the code of selection bindings (`entryBase`, `entryData`); unit tests
- [x] 2.4 Build the wrapper (entries key, total key, fixed values, shared parts in the view's locale); views without a selection; unit tests
- [x] 2.5 Router for `GET /views/<name>` (404 unknown, 405 other methods, JSON, HEAD); mounted outside `/api/v1`; unit tests

## 3. Caching

- [x] 3.1 Keep view answers in the page cache per view and sorted query string, with the tags of the picked types and the shared documents read; X-Cache header; unit tests
- [x] 3.2 Functional tests: hit on the same parameters in another order; a write of a picked type clears it; a write of a shared document read by a view clears it

## 4. Functional tests

- [x] 4.1 A test set with two views (entries with value maps and shaping; definitions only from a shared document) and the scenarios of the spec: answer shape, parameters, 400 cases, locale, unpublished content, limit

## 5. Docs

- [x] 5.1 New page `documentation/templates/views.md`: purpose, declaration, parameters, shaping, wrapper, locale, limits, caching, an example for a browser application that expected the answer of a CMS interface, and how to move from an endpoint to a view
- [x] 5.2 Manifest reference and `documentation/templates/types.md` (link from shaping selections); `documentation/reference/api.md` (`/views/<name>`); `documentation/operators/endpoints.md` (views as the replacement of proxied CMS answers) and `page-cache.md` (view answers)
- [x] 5.3 OpenAPI document: `/views/{name}`
- [x] 5.4 CHANGELOG, Unreleased

## 6. Checks

- [x] 6.1 Unit and functional tests, ESLint, `openspec validate --strict`
