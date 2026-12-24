# Proposal

## Why

A selection reaches its template as a list of entries shaped like the content: `{ id, type, data, metadata, path }`. Existing frontend patterns expect something else, for example a teaser list expects `records` with `headline`, `url`, `picture` and `kicker` at the top of each entry, or a single `project` object instead of a list. Handlebars cannot build a list of a different shape. A template set must therefore copy the pattern's markup and rewrite it for the entry shape, and the copy drifts from the frontend.

Comparing the contexts a CMS gives existing patterns with what a set receives shows that this, and the formatting of values, are what keeps a set from using an existing frontend's patterns as they are. Formatting moves to the publishing side; the shape of entries resolved at delivery cannot, because selections are resolved on every delivery.

List slots have the same gap in a smaller form: their entries hold the child's markup and single named values, but a pattern that expects each entry to be the child's data (a contact list, a logo wall) cannot be served without a copy.

## What Changes

- A type definition MAY bind a selection property, like a slot:
  - `key`: the key under which the template receives what the selection picked (default: the property's name);
  - `as`: `list` (default), or `one` for the first picked entry alone, left out when nothing is picked;
  - `entryBase`: a path to an object of the picked entry that each entry starts from, for example `data.teaser`;
  - `entryData`: further keys of each entry, each with a path to a value of the picked entry (`id`, `type`, `path`, or `data` or `metadata` followed by property names). Keys may name nested positions with dots, for example `kicker.docType`. A value the picked entry lacks is left out.
- Without a binding, a selection is handed over as before.
- A list slot MAY state `entryBase` as well; `entryData` keys of a slot MAY name nested positions with dots.
- Derived types inherit the bindings of their base, as they inherit slots.
- Bindings are checked when the type definitions are loaded; a wrong binding rejects the set of definitions and names the type and property.

Not changed: what a selection picks, when it is resolved, the public query API, the JSON delivery of items and pages (bindings apply to templates only).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `template-rendering`: selections in templates can be bound to a key and an entry shape; list slots can start entries from an object of the child and place values at nested keys.

## Impact

- **Code:** `src/services/types/type-registry.js` (checking and inheriting bindings), `src/services/templates/tree-renderer.js` (shaping entries), `src/services/templates/value-paths.js` (setting a value at a nested key), with unit and functional tests. The Mustache and Pug adapters receive the same context, so they need no change.
- **Documentation:** `documentation/templates/types.md` and `selections.md`, CHANGELOG.
- **Template sets:** additive. Sets without bindings render as before. Sets that copied pattern markup only to reshape entries (teaser lists, a single picked page, contact lists, logo walls) can render the patterns directly.
- **Overlap:** the open change `optional-template-engines` touches `template-set.js` and the renderer's engine loading, not the type registry or the tree renderer; CHANGELOG and contributors' architecture may need a rebase.
