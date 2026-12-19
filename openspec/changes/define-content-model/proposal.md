# Proposal

## Why

The prototype accepts five fixed item types with flat string or integer attributes. A real project needs dozens of types with nested data, and the concept (`documentation/concept.md`) requires a contract that source, server and frontend can all check. This change defines the model the other proof-of-concept changes build on.

## What Changes

- Types become definitions held by the server. A type definition names a page type or item type, carries a JSON Schema for its data, declares the slots that can hold child items, and states how the type is delivered (rendered by a template, or provided as data to an application).
- Type definitions are owned by the frontend, not by content sources. Sources and frontend tooling can read them from the server.
- A type definition can be derived from another, for content that comes in several forms sharing most of their data.
- Content of a type that has no definition is rejected.
- Pages gain a `type`, a `data` object validated against the type's schema, a `locale` and a list of `assets`.
- Items gain a `data` object validated against the type's schema.
- A page or item places its child items itself: it carries `slots`, and each slot is an ordered list. An item does not state where it is placed.
- Items are either **embedded** in a parent, written and removed with it, or **independent**, written on their own through the item endpoints and usable in any number of places by reference.
- **Selections** pick independent items, or pages, by type, filter and order, for lists such as the latest news of a category. They are resolved when content is delivered, so a newly published item appears in every matching list without those pages being written again.
- Independent items and pages of a type can be queried publicly as JSON with the same filters, for applications.
- **BREAKING** Item `type` is no longer limited to `dynamic`, `list`, `news`, `project`, `event`. Any registered item type is accepted; an unregistered type is rejected.
- **BREAKING** Item `attributes` (flat values, with the fixed `status` values) and item `content` (a string) are replaced by `data`.
- **BREAKING** An item no longer has a `parent` property. Placement is stated by the parent.
- **BREAKING** The `items` array of a page document is replaced by `slots`.
- **BREAKING** Deleting a page or item removes the items embedded in it. Deleting a page that has child pages is refused for every page, not only for the root.
- A page read as JSON includes its items as a tree, by slot and in order, with references and selections resolved.

Not part of this change: rendering with the frontend's templates, batches and targets, persistence, files and image variants. Each has its own change.

## Capabilities

### New Capabilities

- `content-types`: type definitions for pages and items, their schemas, slots and delivery mode, and validation of content against them.
- `content-selections`: selecting independent items or pages by type, filter and order, in content and through a public query.

### Modified Capabilities

- `content-pages`: pages carry a type, typed data, a locale, assets and slots; deletion rules change.
- `content-items`: free item types, typed nested data, embedded and independent items, placement in slots by the parent.
- `page-delivery`: a page delivered as JSON includes its item tree.

## Impact

- `spec/feServerAPI.yaml`: Page and Item schemas change; new read endpoints for type definitions.
- `src/middleware/items.js`, `src/middleware/pages.js`, `src/config.js`: validation and storage.
- `ajv` and `ajv-formats` move from development dependencies to runtime dependencies.
- Existing unit and functional tests for items, and fixtures under `tests/fixtures/`, need to follow the new shape.
- The bundled demo templates read `attributes` and `content` and need to follow.
