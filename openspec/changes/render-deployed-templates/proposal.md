# Proposal

## Why

The prototype renders with demo templates from its own source tree. The concept requires that templates are deployed from the frontend bundle directly to a server instance, and that a project can run the server with its own templates without changing the server. A trial outside the repository with the Handlebars templates of an existing frontend bundle, written for a Fractal pattern library, showed that all of them compile and render in plain Node with a handle registry, a `render` helper and layout inheritance.

## What Changes

- A **template set** becomes the unit the frontend deploys: templates, type definitions, static files and a manifest with name and version.
- A set is validated before it becomes active. A set that fails validation does not replace the active one.
- The server reports the name and version of the active set, so a source can check what it publishes against.
- Templates are addressed by handle (`@name`), can render other templates, and can extend layouts.
- A page is rendered from its item tree: child items are rendered first and handed to the parent's template through slot bindings declared in the type definition. Items picked by a selection are handed to the template as data.
- Shared data such as interface labels is available in every template.
- The server produces the complete HTML document. The set's shell supplies `<head>`, styles and scripts; the page template supplies the body.
- The server serves the static files of the active set.
- **BREAKING** The template is selected by the type definition. A content document can no longer name its own template.
- **BREAKING** A page or item that fails to render answers with status 500. Today it answers with status 200 and an error page.
- The server ships a minimal default set in Handlebars, active when no other set is configured: the page type `default` with the slot `main`, and templates for a page, the lists of pages and items, the error page and the document shell. It defines no item types.
- **BREAKING** The `engine` query parameter and the `preferredEngine` property of content are removed. They served to demonstrate the adapters in the prototype. The language the active set declares in its manifest is the engine for everything the set renders.
- **BREAKING** The demo types and templates (news, event, project, dynamic, list, collection, widget) leave the server's defaults. They become part of an example set under `examples/`, which serves as a demonstration and as the set the functional tests run with.
- Handles, rendering one template from another, layout inheritance and slot bindings are provided for Handlebars. The Pug and Mustache adapters stay as they are: a set in one of those languages renders pages and items with the generic templates of its language.
- A project runs a released server with its own set by configuration alone.

## Capabilities

### New Capabilities

- `template-deployment`: template sets, their validation, activation and identification.

### Modified Capabilities

- `template-rendering`: template selection by type, handles, composition, item tree rendering, shared data, document shell; the server ships a minimal default set.
- `page-delivery`: static files of the set; rendering failures answer with status 500.

## Impact

- `src/services/templates/`: renderer and Handlebars adapter; new registry for sets.
- `src/config/templates.js`: replaced by the manifest of the active set.
- **BREAKING** Configuration: `TEMPLATE_SET` names the set location and replaces `TYPES_DIR`, since a set brings its own type definitions.
- New runtime dependency `handlebars-layouts`.
- `templates/`: reduced to the minimal default set with a manifest and type definitions.
- An example set under `examples/` holds the demo types and templates and exercises handles in nested directories, `render`, layouts and both kinds of slot binding. Its names and content are neutral. The functional tests start the server with it. No project's templates or type definitions are part of this repository.
- Tests in `tests/functional/template-rendering.test.js` and `tests/unit/services/templates/` that rely on content-chosen templates need to follow.
