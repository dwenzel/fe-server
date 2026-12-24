# Design

## Context

- `TreeRenderer.contextOf` (`src/services/templates/tree-renderer.js`) builds a template's context: it copies the node's data, replaces each selection property with `entries.map(entryOf)`, and adds each slot under its key, for list slots with `entryKey` and `entryData` values (`valuesOf`).
- `TypeRegistry` (`src/services/types/type-registry.js`) checks slot bindings (`checkSlotBinding`, `checkEntryData`), derives `selections` (the property names declared as `$ref: selection`) and resolves inheritance; slots are inherited as a whole unless the derived type states its own.
- `value-paths.js` reads values by path (`valueAt`); `page-tree-cache.js` has a private `setAt` for nested keys.
- The page cache tags a page by the types and ids its selections can pick, not by the values read from the entries (`recording-reads.js`), so shaping entries does not affect invalidation.
- JSON delivery carries selections separately (`selected[property] = { total, entries }`), apart from the rendering context.

## Goals / Non-Goals

**Goals:**
- Declarative shaping of selection entries for templates, with the same vocabulary as slot bindings (`key`, `as`, `entryData`) plus `entryBase`.
- The same `entryBase` and nested entry keys for list slots.
- Errors in bindings found when the definitions are loaded, not at rendering.

**Non-Goals:**
- Conditions, fallbacks between selections, computed or formatted values: a template still decides between values (`{{#if}}`), and values are formatted when they are published.
- Shaping the JSON delivery or the public query API.
- Bindings for selections below the top level of the data (selections are top-level only).

## Decisions

### 1. Bindings in a `selections` object of the type definition

```json
{
  "name": "teaser-list",
  "kind": "item",
  "schema": { "properties": { "entries": { "$ref": "selection" } } },
  "selections": {
    "entries": {
      "key": "records",
      "entryBase": "data.teaser",
      "entryData": { "url": "path", "kicker.docType": "data.teaser.docType" }
    }
  }
}
```

A separate object beside `slots`, keyed by the selection property. It keeps the schema plain JSON Schema (it describes the published data, which bindings do not change) and mirrors `slots`, which set authors already know.

Alternatives:
- A generic list helper in templates (`map` over entries with paths): every template would repeat the mapping, the template languages differ in what helpers they can express, and the result is harder to check before rendering.
- Shaping in delivery: applications reading JSON would lose the raw entries, and the binding is a concern of the templates of one set.

### 2. Paths

Selection entries use `id`, `type`, `path`, or `data` / `metadata` followed by property names (the entry a template receives today). Items picked by a selection have no `path` and `metadata`; such values are left out. Slot bases use `data` or `data.<…>` only (the child's own data); slot `entryData` keeps its paths (`id`, `type`, `data…`).

Reading uses `valueAt`. Writing nested keys uses `setAt`, moved from `page-tree-cache.js` to `value-paths.js` and shared. Keys and paths reject the segments `__proto__`, `prototype` and `constructor`.

### 3. Building an entry

1. Start with a deep copy of the object at `entryBase` (`structuredClone`; published data is JSON), or `{}` if there is no base or the value is not a plain object. The copy keeps the picked page's data unchanged when nested keys are written.
2. Set each `entryData` value that is not `undefined`, in the order of the definition, with `setAt`.
3. For slots: set the markup under `entryKey` last, so a base cannot hide it.

With neither `entryBase` nor `entryData`, a selection binding keeps today's entry (`entryOf`) and only changes key and form.

### 4. Form `one`

The first shaped entry is set under the key; with no entries the key is not set at all, so `{{#if project}}` works and a template does not get an empty object.

### 5. Validation and inheritance

`checkSelectionBinding` beside `checkSlotBinding`: the property must be among the type's selection properties (own schema or inherited), `as` in `list`/`one`, `key` a non-empty string, `entryBase` and `entryData` paths valid, `entryData` keys non-empty dotted names. The checks run after the schemas are resolved, because selection properties can come from a base type. A derived type inherits the base's `selections` object unless it states its own, as with `slots`.

The renderer applies a binding only to properties the data holds as a selection; a binding never creates a key for a property that is missing in the data (today's behaviour for unbound selections).

## Risks / Trade-offs

- [Deep copy per entry costs time for large bases] → bases are small teaser objects; lists are limited by the selection's limit. Measured in the existing selection benchmarks if needed.
- [Two places shape entries: bindings and templates] → bindings only move and copy values; anything conditional stays in templates. The documentation states this boundary.
- [Key collisions: `key` equal to another data property or slot key] → the binding's key overwrites, like a slot key does today; documented, not rejected, to keep the rule the same as for slots.

## Migration Plan

Additive. Definitions without `selections` and without `entryBase` behave as before. No data migration; rollback is removing the bindings from the set.
