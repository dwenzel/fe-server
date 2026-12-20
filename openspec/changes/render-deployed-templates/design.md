# Design

## Context

See `proposal.md`. Frontend bundles built around a Fractal pattern library ship Handlebars templates in nested directories, each beside a context file with fixture data, together with styles, scripts, fonts and images. Such a bundle contains no document shell, no manifest and no type definitions; in a CMS integration the shell and the template helpers come from the CMS.

Templates of this kind use, beyond core Handlebars: a `render` helper, partials addressed by handle, and `extend` / `content` / `block` for layouts. Page and container templates expect the markup of nested content under keys of their context, either as one string or as a list of entries. Interface labels are read from a context key that the integration merges into every render.

## Goals / Non-Goals

**Goals:**
- Render templates of such a bundle unchanged.
- Keep everything that belongs to a project in its set, nothing in the server.
- Let a frontend deployment change templates without touching the CMS.
- Let a project run a released server with its own set.

**Non-Goals:**
- A transport for deployment (upload endpoint, package registry). The frontend's pipeline places the set on the instance; the server activates it.
- New capabilities for the Pug and Mustache adapters.
- Caching of rendered pages.

## Decisions

### The set is a directory with a manifest
`template-set.json` at the root of the set holds name, version, default language, public path, styles, scripts, shell template and shared data names. Type definitions live in `types/`, one JSON file per type.

Templates are the files below `templates/` with an extension of the set's language, at any depth; static files are below `static/`. Every manifest entry is required; the lists may be empty.

A set can be assembled from two directories: the frontend's build output (templates and static files) and a set description (manifest, types, shell). Both may contain `templates/` and `static/`, so a project copies its bundle into that layout. `TEMPLATE_SET` names the set or its description, `TEMPLATE_BUNDLE` the bundle. This lets a project use an existing bundle as it is built today and keep the description beside it. In the long run the frontend's pipeline packages a complete set.

Alternative considered: generate the description from the pattern library's fixtures. Rejected as the starting point because the fixtures are not reliable as a contract; see `define-content-model/design.md`.

### Slot bindings map the item tree onto what the templates expect
A type definition declares per slot `{ "key": "mainContent", "as": "markup" }` or `{ "key": "columnLeft", "as": "list", "entryKey": "renderedContent" }`. Existing templates keep reading the keys they read today, while the published data contains no markup.

Alternative considered: require templates to iterate over child items. Rejected because templates of an existing project must keep working in its pattern library and, during a transition, in its CMS.

### `render` does not fall back to fixture data
With no context, Fractal renders a component with its fixture data. CMS integrations of the same templates fall back to the value under the handle in the root data, or to an empty context. The server does the latter; otherwise missing data would show demonstration texts on a live page.

### Handlebars with `handlebars-layouts`; helpers come from the server
The trial used `handlebars` 4.7 and `handlebars-layouts` 3.1 with a synchronous `render` helper of about fifteen lines. The server offers a fixed list of helpers. Sets cannot add helpers, because that would mean executing code from a deployment artefact. Program files in a bundle, such as fixture files, are ignored.

### The default set holds only what every instance needs
A server without a configured set shows pages: the page type `default` with the slot `main`, and templates for a page, the lists of pages and items, the error page and the shell. It defines no item types, since every item type is a decision of a project. The list of items is an endpoint of every instance, so its template stays. The demo types and templates the prototype grew move into an example set under `examples/`, together with the features the tests need: nested directories, a base layout, `render`, both kinds of slot binding and a selection. One set thus serves as a demonstration of what a set can do and as the set the functional tests run with.

Alternative considered: keep the demo types in the default set. Rejected because every instance would then accept items of types such as `news` that its frontend does not know.

### The set's language is the engine; Pug and Mustache stay as they are
The server is meant to support several template languages, and a set declares its language. That language is the engine for everything the set renders. The `engine` query parameter and the `preferredEngine` property of content, which let the prototype show the same page in each language, are removed: a frontend delivers templates in one language, and a request or a content source choosing another would only reach templates the set does not have.

For now the work goes into Handlebars only. The Pug and Mustache adapters stay; handles, `render`, layouts and slot bindings are not built for them. A set in one of those languages is therefore limited to what the adapters offer today. The default set and the example set are Handlebars sets and contain no Pug or Mustache templates.

### The shell is a template of the set
The server must not know which fonts a project preloads or which class its body carries.

The shell receives `body` (the markup of the page), `title`, `metadata`, `locale` (the effective locale, if any), and `styles` and `scripts`: those of the manifest under the public path first, then those in the page's assets. An item requested by id is rendered into the same shell.

### Rendering by type, and the generic templates
A page or item of a Handlebars set is always rendered with the template its type definition names, as described above. The lists of pages and items and the error pages are not types; they are rendered with the generic templates under `templates/<language>/` of the set (`pages/page-list`, `items/item-list`, `errors/error`, layout `layouts/main`). A set in Pug or Mustache also renders its pages and items there (`pages/page`, `items/item`), with the generic page context including the page tree. The generic templates are also indexed as handles, so the templates of the types have names of their own (`@document`, `@default-page`, `@demo-item`).

The page tree for navigation is part of the generic page context only. A Handlebars set does not receive it yet.

### Activation by restart or request
An authenticated request (`POST /api/v1/backend/template-set/activate`) re-reads the configured location, validates, and swaps the active set in one assignment; an invalid set is answered with 422 and every problem. This is enough for a deployment script and keeps the server free of archive handling.

Everything that depends on the set (types, content store, middleware, renderer, routers) is built together for each activation, around the one database and one write lock. The dispatchers take the active set when a request arrives, so a request is served entirely by one set. Each renderer has its own Handlebars instance, so partials of two sets cannot mix.

### Example set in the test fixtures
The tests need a set that uses every feature. It is written for this repository with neutral names and content. Rendering a real project's bundle is tested in that project.

## Risks / Trade-offs

- [Handlebars in Node differs in details from the implementation a CMS uses for the same templates] → A project compares the output of both for a set of pages and reports differences; fixes that are general go into the server.
- [Slot bindings and shell repeat knowledge that also lives in a CMS integration] → Accepted during a transition; afterwards the set is the only place.
- [The compatibility report reads every stored page and item on each activation and at start] → Acceptable for the proof of concept, since activation is rare; for large sites it can run after the swap or be limited to the types whose definitions changed.
- [Interface labels are shared data but have no owner yet] → Until decided, the source publishes them; see change `publish-to-targets`.
