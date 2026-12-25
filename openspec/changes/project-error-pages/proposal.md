# Proposal

## Why

A path that matches no page answers with the server's built-in error page. That page still uses the layout of the prototype: the title "… - Frontend Server", a headline "Frontend Server", links to `/api/v1/pages` and `/api/v1/items`, and a back link to the page list. A site has no way to show its own error page, although content management systems usually let editors choose one, and a set has no way to style one.

## What Changes

- The source can name, per locale, a published page as the error page for a status. It does this in a shared document `errors`, for example `{ "404": "<page id>" }`. For a missing page, the server answers at the requested address, without a redirect, with status 404 and the named page rendered as it is at its own address.
- A set can declare error templates in its manifest (`errors`, per status and a `default`). The server uses them when the source names no page for the status, or when the named page is missing or cannot be rendered. The template is rendered within the set's shell, with the shared data and the menus.
- Locale and section of an error answer come from the nearest stored page above the requested address. So `/en/unknown` gets the English `errors` document, the English shared data and the menus of the English section.
- **BREAKING** for anyone who relied on it: the built-in error page becomes neutral. It shows the status and a short message, with no API links, no stack trace and no prototype layout. It is the last fallback.
- The same order applies to the other HTML error answers of page delivery: an unknown page or item id requested as HTML, and a page that cannot be rendered (500). An error answer never discloses internal details.
- JSON error answers stay as they are. Error answers are still not kept in the page cache.

The publishing side, that is reading a CMS's error handling and publishing the `errors` document, is a separate change in the adapter. This change defines the contract: the document's name and shape.

## Capabilities

### New Capabilities
- `error-pages`: how the server answers a missing page or a failure in HTML: the order of named page, set template and built-in page; the status; the locale and section of the answer; the shared document `errors`; caching.

### Modified Capabilities
- `template-rendering`: the requirement "Error pages" changes. The built-in error page is neutral, and a set's error template is rendered within its shell.
- `template-deployment`: a new requirement "Error templates in the manifest", which validates the `errors` section before activation.

## Impact

- Code:
  - `src/routers/pagesRouter.js`: the four places that call `renderError`, plus `sendRenderFailure`.
  - `src/services/templates/template-renderer.js` (`renderError`).
  - The Handlebars set renderer and document renderer, to render a template in the shell without a page.
  - Manifest validation in `src/services/templates/template-set.js`.
  - Path resolution, to find the nearest stored page above an address.
- Templates of the default set: `templates/templates/handlebars/errors/error.hbs`; the layout `layouts/main.hbs` is no longer used for errors.
- API: no new endpoints. `errors` is published like any shared document (`PUT /api/v1/backend/shared/errors?locale=…`).
- Docs:
  - templates: a new page on error pages, plus the manifest reference;
  - publishers: the `errors` document;
  - operators: what visitors see on an unknown address.
- Adapters: the publisher can send `errors`. Until it does, sets with an error template already get project error pages.
