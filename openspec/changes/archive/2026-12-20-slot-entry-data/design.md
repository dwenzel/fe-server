# Design

## Context

Slot bindings live in the type definition: `{ "key", "as": "markup" | "list", "entryKey" }`. The tree renderer renders each child and hands the parent's template either the joined markup or a list of `{ [entryKey]: markup }`. Children delivered as data produce no markup and no entry.

## Decisions

### Named values in the binding, not the whole child in every entry
The alternative was to put the child's id, type and data into every entry and let the template pick. That needs no new syntax, but it ties templates of a bundle to the shape of the published content, which the type definitions exist to describe. With `entryData`, the type definition maps the content to what the template reads, as `key` and `entryKey` already do.

### Paths: `id`, `type`, `data.…`
A path is a dot-separated list of property names, starting with `id`, `type` or `data`. `name` is not offered: the content model describes it as a label for editors and logs, not used for delivery. Slots of the child are not offered: their markup reaches the child's own template. Array indices are not supported; a value that is an object or a list is handed over as it is.

### Missing values
A value the child lacks is left out of the entry, so `{{#if label}}` in the template works, and nothing is invented (see "Rendering uses published data only").

### Validation
`entryData` must be an object whose keys are non-empty and differ from the entry key, and whose values are paths as above. It applies only to a slot bound as a list. A violation makes the type definition, and with it the set, invalid.

## Risks

- A path to a property the schema does not define is not detected at validation time. Checking paths against the child types' schemas would need the slot to declare which types it accepts, which slots do not do today.
