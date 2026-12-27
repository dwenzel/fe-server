## Why

Browser applications that a site takes over from its CMS, such as a media library or an event calendar, often load their entries from a JSON interface of that CMS. They expect that interface's exact answer: its keys, its nesting, its wrapper. Today the server can only forward such calls to the CMS through its endpoint proxy. The CMS then stays needed at runtime, and the entries point to its files, so the server must also redirect file paths to it (`FILE_REDIRECTS`).

The server already holds the published pages behind most of these answers, with their teaser data and their files. The public query (`/api/v1/query/pages`) can pick them, but it answers in the server's own shape and with at most 100 entries, and its parameters are the server's, not the application's. Sets already shape selections for templates (`entryBase`, `entryData`). This change lets a set shape a query for a browser application in the same way.

## What Changes

- A template set can declare **query views** in its manifest: named, read-only JSON answers, each served at `GET /views/<name>`.
- A view states:
  - a **selection** (pages or items, types, filters, order, a limit), as selections in content do;
  - **parameters**: query parameters of the application, each bound to a part of the selection, optionally through a value map (for example the application's type number `304` to the type `press-release`), so the application keeps calling with its own parameters;
  - an **entry shape**, with `entryBase` and `entryData` as for selections in templates;
  - a **wrapper**: the key of the entry list, an optional key for the total, fixed values, and parts of a shared document (for example filter definitions or fallback images the source publishes once).
- The locale of a view's pages comes from a `locale` parameter or the view's default.
- A view may allow more entries than the public query (a limit set per view, up to the server's setting `VIEW_MAX_ITEMS`, default 2000), because such applications often load a whole list once and filter it in the browser.
- View answers go through the page cache with the tags of what they read, so content writes clear them as they clear pages.
- The server checks view declarations when a set is activated, like menus and selection bindings, and names the view and the option in each problem.
- Documentation: a page for set authors, the manifest reference, the API reference and the operator notes on caching.

Out of scope:
- Writing, searching or full text matching through views; search has its own interface.
- Values computed per request beyond what parameters, value maps and shaping can express, and constants per type. Values such as formatted dates, numeric ids or type numbers of the source are published with the content, as for templates.
- Changes to the publisher or a mapping. A source that wants to serve an application this way publishes the entries' values in the application's form, and its filters as a shared document. That is the source's own change.
- Removing `FILE_REDIRECTS`. Installations can drop it once no application reads files from the CMS.

## Capabilities

### New Capabilities
- `query-views`: named JSON answers that a template set declares over a selection, with parameter bindings, entry shaping, a wrapper and caching.

### Modified Capabilities
- `template-deployment`: activation checks the view declarations of a set.
- `page-cache`: view answers are kept and cleared like pages.

## Impact

- Code: the manifest schema and checks (`src/services/templates/template-set.js`), a new router for `/views/<name>`, the selection resolution (`src/services/content/selections.js`, reused, with a per-view limit), the shaping of selection bindings (reused), the page cache tags.
- API: a new public route `GET /views/<name>`; the OpenAPI document.
- Sets: optional; sets without views are unchanged.
- Security: views are read-only and answer only what the set declares; they expose published content as pages already do. The content security policy of pages is not affected (same origin).
