# Tasks

## 1. Built-in error page

- [x] 1.1 The built-in error page is built by the server in code, independent of the active set: a complete, neutral document with the status and a short, escaped message, and no stack, no API links and no server name. `TemplateRenderer.renderError` is removed. The generic `errors/error` templates of the default set and the example sets become neutral too (no stack, no API link, no layout). Unit and functional tests check the absence of `/api/v1`, of "Frontend Server" and of a stack, for 404 and 500.

## 2. Nearest page and context

- [x] 2.1 Repository method `resolveNearest(segments)` → `{ page, complete }` in the SQLite and memory repositories, the base class and the read recorder (same tags as `resolvePath`). Unit tests cover:
  - a full match;
  - a partial match below a language branch;
  - no root page.
- [x] 2.2 The slug resolver keeps the nearest page for unmatched addresses. The context of an error answer:
  - for an address, the nearest page, else the root;
  - for a page that fails to render, that page;
  - otherwise, the root.

  Its locale is the effective locale.

## 3. Set error templates

- [x] 3.1 Manifest validation in `template-set.js`:
  - `errors` keys are `default` or `400`–`599`, and each value is an object with a `template` that exists in the set;
  - `errors` is rejected in a set without a shell (Pug, Mustache);
  - all problems are reported together.

  Unit tests cover a valid section, a missing template, an unknown key and a value without a template.
- [x] 3.2 `DocumentRenderer.error(status, { shared, locale })`: renders the template for the status, else for `default`, with `{ status }`, inside the shell, with empty title and metadata. Unit tests cover a status template, the default and no declaration.

## 4. Error answers

- [x] 4.1 New module `src/services/content/error-answers.js`. For HTML error answers it walks:
  1. the page that `errors` names, for the context locale with fallback to the document without a locale (valid keys and string values only);
  2. the set template;
  3. the built-in page (built in code; it cannot fail, so no fragment step follows).

  Each failing step is logged and leads to the next. Unit tests cover each step, a named page that is not stored, a named page that fails to render, and malformed entries.
- [x] 4.2 A named page is rendered with the normal page path (`deliverPage`, `sharedFor`, `documents.page` or the engine renderer). The set template gets `sharedFor(contextPage)`. The status is kept in every step.
- [x] 4.3 `pagesRouter.js`: these callers use the module:
  - the unknown address;
  - the unknown page id and the unknown item id requested as HTML;
  - `sendRenderFailure`;
  - the generic 500.

  JSON answers stay unchanged.
- [x] 4.4 Functional tests:
  - an unknown address with a named page answers 404 at the same address, with the page's markup;
  - the named page at its own address answers 200;
  - an English `errors` document is used below the English branch;
  - a set template is used when no page is named;
  - the built-in page is used with neither;
  - a render failure gives 500 without internals;
  - the JSON request is unchanged;
  - two requests to an unknown address are both `X-Cache: MISS`.

- [x] 4.5 The backend accepts the shared document `errors` (per locale and without) whether or not the set lists it under `shared`; other unlisted names are still refused. Unit and functional tests.

## 5. Example set and documentation

- [x] 5.1 The example set gets an error template (`default`) and the dev content a sample `errors` document, so that the getting-started flow shows both steps.
- [x] 5.2 Documentation:
  - templates: a new page "Error pages" (order, context, template data), plus the manifest reference;
  - publishers: the shared document `errors` (name, shape, locale, reserved name);
  - operators: what an unknown address shows;
  - API reference where shared documents are listed;
  - changelog entry, with the neutral built-in page noted as a visible change.

## 6. Checks

- [x] 6.1 All unit and functional tests, ESLint, the docs build and `openspec validate --all --strict` pass.
