# Proposal

## Why

A slot bound as a list gives each entry only the markup of one child. Templates of a frontend bundle often need more per entry. An accordion, for example, loops over its panels and reads a title beside the rendered content. The title is part of the child's data, and the template of the parent has no way to reach it.

## What Changes

- A slot bound as a list can name further entry keys and, for each, the value of the child that fills it: `"entryData": { "label": "data.header" }`. Every entry then holds the child's markup under `entryKey` and the named values under their keys.
- A value is named by a path into the delivered child: `id`, `type`, or `data` followed by property names (`data.header`, `data.image.alt`). A value the child lacks is left out of the entry.
- A type definition with an invalid `entryData` is rejected, like other invalid slot bindings.

## Capabilities

### Modified Capabilities

- `template-rendering`: list entries of a slot can carry named values of the child.

## Impact

- `src/services/templates/tree-renderer.js`: list entries.
- `src/services/types/type-registry.js`: checking the binding.
- README, example set (a type that uses `entryData`).
