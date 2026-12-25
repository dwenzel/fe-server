# Design

## Context

Today every HTML error answer goes through `TemplateRenderer.renderError(message, status)`. It renders `errors/error` of the server's own default set with that set's engine, inside the prototype layout `layouts/main.hbs`. The active set plays no part. There are five callers in `src/routers/pagesRouter.js`:
- an unknown address (in `renderResolvedPage`);
- an unknown page id requested as HTML;
- an unknown item id requested as HTML;
- `sendRenderFailure` (500 for a page or item that fails to render);
- the generic 500 near the end of the router.

Path resolution (`resolvePath`, in the SQLite and memory repositories) returns the matched page or `null`. It does not say how far the match went.

A Handlebars set renders documents through `DocumentRenderer`: `page()` and `item()` put a body into `shell()`. The shared data of a render come from `sharedFor(page)` in the router, which joins the shared documents the set names, for the page's locale, with the menus computed for that page. Pug and Mustache sets have no shell and render with generic templates.

`SharedData.forLocale` reads only the names the set lists under `shared`, falling back from the locale to the document without a locale.

## Goals / Non-Goals

**Goals:**
- One place decides how an HTML error answer is made, for all five callers.
- Named pages and set templates reuse the existing page and shell rendering, so that they look exactly like the site.
- The context of the answer (locale, section, menus) comes from the requested address, not from the error page.

**Non-Goals:**
- Access protection (403 pages are only carried by the contract).
- Error answers for requests to the API, files, endpoints and static files of the set. They keep their current text or JSON answers.
- Search: error pages are indexed or not as their page type says. This change does not touch the index.
- The adapter side: reading a CMS's error handling and publishing `errors`.

## Decisions

### 1. An error-answer service in front of the renderers
A new module, `src/services/content/error-answers.js`, takes `{ status, path?, locale?, page? }` and returns the HTML. It walks the order:
1. page named in `errors`;
2. set template;
3. built-in page.

Each step is tried in a `try`. A failure is logged and leads to the next step. The built-in page is built in code (decision 7) and cannot fail, so no further step follows it. The minimal fragment remains only as the fallback of generic rendering in `renderContent`.

The router's five callers use it, and `renderError` remains only as the built-in step.

*Alternative:* put the logic into `TemplateRenderer`. It has no access to the repository, the shared data or the menus, and these live in the router today. A separate module keeps `TemplateRenderer` about templates.

### 2. Nearest page above an address
A new repository method returns the deepest page matched along the segments, with a flag for whether all segments matched: `resolveNearest(segments)` → `{ page, complete }`. It is implemented in both repositories and in the read recorder (same tags as `resolvePath`).

The slug resolver stores the result, so the error answer needs no second walk.

For errors without an address (unknown id, render failure), the context is:
- for a render failure of a page, that page itself;
- otherwise the root page.

*Alternative:* walk the path again with repeated `resolvePath` calls. That costs one query per prefix and duplicates logic.

### 3. Reading `errors` outside the set's shared list
The service reads `errors` with `repository.getShared('errors', locale)` and falls back to the document without a locale, like `forLocale`. It does so whether or not the set lists `errors` under `shared`.

The backend accepts the shared document `errors` for publishing whether or not the set lists it; any other name the set does not list is still refused. Reading, listing and removing it work like any shared document.

The locale is the effective locale of the context page.

Keys are accepted only if they are a status 400–599 and the value is a string. The page is looked up with the normal delivery (`deliverPage`). If it is not stored, the service goes on to the set template.

*Alternative:* require the set to list `errors` under `shared`. That would tie a decision of the source to the set, and a set would hide error pages by forgetting a name.

### 4. A named page renders as itself
The named page is rendered with exactly the code path of a delivered page: `deliverPage`, `sharedFor(page)`, then `documents.page()` (or `renderWithEngine` for Pug and Mustache). Only the status changes.

Its menus mark the error page as current, as at its own address. The context page decides only which `errors` document is read.

*Alternative:* render the named page with the requested address's section and menus. That would make the error page's markup depend on where the visitor was, and differ from what editors see at its own address.

### 5. A set template renders in the shell without a page
`DocumentRenderer` gets `error(status, { shared, locale })`. It renders the template that the manifest's `errors` names for the status, else for `default`, with the context `{ status }`. It puts the result into `shell()` with:
- an empty title and empty metadata;
- the context page's locale;
- no assets.

Shared data and menus come from `sharedFor(contextPage)`.

The shell gets an empty title because the rule "rendering uses published data only" forbids default texts. The set's shell can take a title from shared data, for example `lang`.

Only Handlebars sets have a shell. Manifest validation rejects `errors` in a set of another language.

### 6. Manifest validation
`errors` is validated with the other manifest sections in `template-set.js`:
- keys are `default` or `400`–`599`;
- each value is an object with a `template` handle;
- the handle exists in the set.

All problems are reported together, like the menu and search checks.

### 7. Neutral built-in page
Today `renderError` renders the generic template `errors/error` of the *active* set (below `templates/<language>/` of the set or its bundle) inside that set's `layouts/main`. Sets that started from the default set carry copies of the prototype's `errors/error.hbs` and `layouts/main.hbs`, so they show the prototype page although they never chose it.

The built-in step is therefore produced by the server itself: a small, complete HTML document built in code, independent of the active set. It shows the status and a short, generic message ("Page not found", "The page could not be displayed"), with the text escaped. It has no stack, no API links and no server name.

`TemplateRenderer.renderError` is removed, because page delivery no longer uses it.

The generic `errors/error` templates of the default set and the example sets stay only as the fallback of the generic page and item rendering in `renderContent`. They are made neutral in the same way (no stack, no API links, no layout).

*Alternative:* keep rendering the active set's `errors/error`. That would leave every copied prototype page in place, and a set would have two ways to style errors.

### 8. Caching
Error answers already have a status other than 200, and the cache keeps only 200 answers. No change is needed. A test covers that a named error page answering 404 is not stored, since it renders like a cacheable page.

## Risks / Trade-offs

- [A named error page whose own rendering fails would produce a 500 inside a 404] → Each step falls back to the next, and the status stays the one of the original error.
- [An `errors` document naming the root or another normal page would serve normal content with status 404] → This is the source's choice. The page stays available at its own address with 200. The documentation says so.
- [Rendering a full page for every unknown address costs more than a small fragment, and bots request many such addresses] → Error answers are not cached. The cost is that of one page render. If this matters, caching 404 answers per context could be a later change.
- [`errors` is a shared document with a reserved meaning] → A set that already uses a shared document named `errors` for something else would see it interpreted. This is documented as a reserved name; no known set uses it.

## Migration Plan

- Sites without `errors` and without an error template get the neutral built-in page instead of the prototype layout. No action is needed.
- A project adds an error template to its set when it wants a styled page. The adapter can publish `errors` independently, and the order makes the two combine.
- Rollback: an older server ignores the shared document `errors` and the manifest section `errors`. Manifest validation checks only the sections it knows, so a set with error templates still activates there. It then shows the old built-in page.
