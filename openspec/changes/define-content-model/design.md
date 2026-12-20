# Design

## Context

See `proposal.md` for motivation and `documentation/concept.md` for the principles. The prototype validates pages and items with hand-written checks and stores submitted documents unchanged. `ajv` is already used in tests to check responses against the OpenAPI document.

## Goals / Non-Goals

**Goals:**
- One definition per type that source, server and frontend can check against.
- Nested content expressed as a tree of items, never as markup.
- A model that can carry the content types of a real CMS project without containing terms of that CMS.

**Non-Goals:**
- Deciding how definitions are deployed (change `render-deployed-templates`).
- Batches, targets, persistence (change `publish-to-targets`).
- Full-text search and facets. Selections filter on published properties only. A project that needs search keeps using a search service beside the server.
- Files and image variants (change `deliver-assets`).
- References between pages. Links are published as resolved paths for the proof of concept.

## Decisions

### Type definitions are owned by the frontend
A definition describes what a template needs. The frontend knows this; the CMS should not have to. Definitions therefore travel with the templates, and sources can only read them.

Alternative considered: sources register types with their content. Rejected because it makes the source the owner of the contract and reintroduces the coupling the project wants to remove.

### JSON Schema for data
JSON Schema is what OpenAPI 3 already uses, `ajv` is in the project, and TYPO3 can validate against it in PHP before publishing.

Alternative considered: no validation, templates tolerate anything. Rejected because gaps would only show as broken pages.

### Schemas are derived from observed renderer data, checked against fixtures
When an existing project moves to the server, its first schemas are derived from the data its CMS passes to the template renderer today, since that is what the templates receive in production. The fixtures of the pattern library are compared against it; differences are recorded as findings. Keys that carry pre-rendered markup for nested content are not part of a schema; they become slots. This work happens in the project, not in this repository.

### Content of an undefined type is rejected
An item or page whose type has no definition is refused, and with it the publication it is part of. The response names the type.

Alternative considered: store the content and leave it out when rendering. Rejected because a page would then be delivered with a gap nobody is told about, and because a publishing action is supposed to be complete.

Alternative considered: store it and render a visible placeholder. Useful on a preview target, but it makes the outcome depend on the target. It can be added later as a setting of the target without changing the default.

### Mapping from the source's kinds of content is the adapter's task
A CMS uses its own distinctions: content elements, records of different tables, and subtypes within them, such as several kinds of news. The adapter that publishes from the CMS maps each of these to a type name of the template set. The server does not know the source's distinctions and offers the adapter two things: the list of type definitions, against which a mapping can be checked when it is configured, and rejections that name the unknown type.

### Derived types for subtypes
Where a kind of content comes in several forms that share most of their data, the forms are separate types derived from a common base. A derived type adds to the base schema and inherits slots, delivery mode and template unless it states its own. The adapter maps each subtype of the source to one derived type.

Alternative considered: one type with a `subtype` property and conditional schema rules. Rejected because the template choice would move into template logic and schemas with many conditions are hard to read and to check.

### `data` replaces `attributes` and `content`
One property per item, shaped by the schema. Keeping `attributes` beside it would leave two places for the same information.

### The parent places its items
A page or item holds its children in `slots`, each an ordered list. An item carries no parent, slot or position.

Alternative considered: each item names its parent, a slot and a position, as the prototype's `parent` property suggests. Rejected for three reasons. It ties an item to one place, so an item cannot be used twice. Order becomes a property of several items that must agree with each other. And it repeats how a CMS such as TYPO3 stores content elements, which is the kind of structure the server is not supposed to mirror.

The server still knows, for every embedded item, which parent holds it; it derives this from the slots.

### Embedded and independent items
Some content exists only as part of a page: a text block, a column container. Other content is published on its own and shown in several places: a news entry in several lists. The model has both. How an item was written decides which it is: inside a slot it is embedded, through the item endpoints it is independent.

Embedded items live and die with their parent, so a source never has to send deletions for them. Independent items are never removed implicitly.

Alternative considered: all items independent, slots hold only references. Rejected because every text block of every page would need its own publishing step and its own explicit removal, and a lost removal would leave stale content.

### Wire format of slots and references
`slots` is an object with one array per slot name. An entry is either a complete item document, which embeds it, or `{ "ref": "<id>" }`, which refers to an independent item. An entry with `ref` carries no other property, so the two cannot be confused. Reading a page or item returns its slots as `{ "id": ... }` for embedded and `{ "ref": ... }` for referenced items; the items themselves are read by id. Delivery resolves them in place (see Delivered item tree).

A write that touches an embedded item directly, or embeds an item that is already held elsewhere, is answered with 409 and the holder `{ "kind", "id" }`, so the source can see where the item lives. Validation errors are answered with 400 and a list of `{ "location", "message" }`, where `location` is a JSON Pointer into the submitted document.

Alternative considered: slots as an array of `{ "slot", "items" }`. Rejected because slot names are unique within a type, and an object makes that structural.

### Page locale and assets
A page's `locale` is a language (ISO 639, two or three letters), optionally a script (ISO 15924) and optionally a region (ISO 3166-1 alpha-2, or UN M.49 such as `419`): the subset of BCP 47 that HTML `lang` attributes use in practice. Extensions and private use subtags are refused. The region stays optional, so a site with one German version can use `de`; a site that distinguishes `de-DE` and `de-AT` states the region.

The locale is stored in its canonical spelling (`de-de` becomes `de-DE`), so selections and comparisons do not depend on how a source spells it. Each site configures its locales (`LOCALES=de-DE,en-US`); a page with any other locale is refused, which also catches well-formed typos such as `de-ED`. The server does not start with an entry that is not a locale. Without the setting every well-formed locale is accepted, which suits development and tests.

The stored page keeps the locale the source sent, in canonical spelling; the delivered page carries the effective locale, inherited from the nearest ancestor that has one.

Alternative considered: requiring the region. Rejected because a site with one version per language gains nothing from it, and the list of locales per site already enforces it where a site wants it.

An asset entry is `{ "kind": "style" | "script", "src": "<url>" }`. Further loading options, such as module scripts or media queries, can be added as optional properties later.

### Removing an independent item removes its references
An editor who withdraws a news entry expects it to disappear wherever it was shown.

Alternative considered: refuse the removal while references exist. Rejected because the source would have to find and rewrite every referring page first, in the right order.

### Selections instead of materialised lists
A list of news is described by what it shows, and resolved when delivered. Publishing one entry then updates every list that matches, with no page being written again.

Alternative considered: the source computes each list and publishes the result as references. Rejected because every new entry would require republishing every page with a matching list, and the source would have to know which those are.

Selections pick independent items or pages. Projects differ in whether an entry such as an article is an item shown in lists or a page of its own in the page tree; the selection works the same for both, and a picked page comes with its path so that a list can link to it.

The filter language is deliberately small: comparison with a value, a set or a range, on properties of the items' data. A source with needs beyond that can still publish a manually composed list as references.

### Selection format
A selection is a JSON object: `{ "pick": "items" | "pages", "type", "filter", "order", "limit", "offset", "below" }`. A type definition declares that a property of its data holds one with `{ "$ref": "selection" }`; the server provides that schema, so a malformed selection is rejected with the same violations as any other data. Checks the schema cannot express follow: the picked type must be defined for its kind, a filter compares in exactly one way, and only page selections take `below`.

A filter is `{ "property", "equals" }`, `{ "property", "in": [...] }` or `{ "property", "from", "to" }` with inclusive, optional bounds. `property` names a data property, nested ones with dots. On a property that holds a list, a filter holds if one of the values matches, which covers categories and tags. Values compare by type: numbers numerically, strings by code point, so ISO dates in time order. A filter value given as text, as in a query string, takes the type of the stored value.

`order` is a list of `{ "property", "direction": "asc" | "desc" }`. Items without the property come last in either direction, and ties are broken by id, so the result is stable. Without `limit` a selection picks every match.

A picked page carries `id`, `type`, `data`, `metadata` and `path`, the path built from the slugs below the root page.

Alternative considered: a query language such as JSON Logic or a subset of SQL. Rejected because every additional operator has to be supported by every storage engine later, and lists on a website rarely need more.

### Public query
`GET /api/v1/query/items` and `GET /api/v1/query/pages` take a selection as query parameters: `type`, `eq.<property>`, `in.<property>` (repeated), `from.<property>`, `to.<property>`, `order=-date,title`, `limit`, `offset` and, for pages, `below`. The response is `{ total, offset, limit, entries }`. An undefined type is answered with 404, a malformed query with 400 and the violations by parameter, including unknown parameters, so that a typo does not silently widen the result.

The query has its own path instead of extending `GET /api/v1/items`, which keeps returning a plain list, and it cannot clash with reading an item by id. The limit defaults to 20 and is at most 100, so that a public endpoint cannot be asked for all content at once; selections in content have no such cap.

Alternative considered: the selection as one JSON parameter. Rejected because query parameters can be written by hand, cached by URL and read in logs.

### Delivered item tree
A page delivered as JSON, and an item read by id through the public API, carry their slots as complete items in slot order, each with its own slots resolved the same way. A reference is delivered as the current content of the item it refers to. The backend API keeps returning the stored form with `{ "id" }` and `{ "ref" }` entries, so a source reads back what it wrote.

A selection stays in `data` as stored, so that `data` still satisfies the type's schema. What it picks is delivered next to the data under `selected.<property>` as `{ total, entries }`: delivered items for a selection of items, page summaries with their path for a selection of pages. Selections are resolved on every delivery; there is no cache yet.

An item that a selection picks while it is already being delivered further up the tree, such as a list that picks lists including itself, is delivered with its data only. References cannot form cycles because they are rejected on write; selections can, because what they pick changes with the content.

Alternative considered: replacing the selection in `data` with what it picks. Rejected because `data` would then no longer be valid against its schema, and a template could not tell the stored selection, such as its limit, from the result.

An item whose type has the delivery mode `data` has no template. Read by id it is always delivered as JSON, also when HTML is asked for, so that an application can load it from the same URL in every case.

### Demo templates walk the tree
The bundled demo templates show the data, the slots and what selections pick generically, with one recursive fragment per engine (a Handlebars partial, a Mustache partial, a Pug mixin). The renderer adds `label`, `dataList`, `slotList` and `selectedList` to every page and item it hands to a template, because Mustache cannot iterate over the keys of an object; each of them is always set, so that Mustache does not pick up the value of an enclosing item. Rendering each item with the template of its type, and handing the result to the parent through slot bindings, is left to the change `render-deployed-templates`.

### The page tree and slugs stay
Language branches fit the existing tree: the English start page is a child of the root with slug `en`. Detail pages of records are pages with their own slug. No path property is introduced.

Alternative considered: a free `path` per page with no tree. Rejected for now because navigation and locale inheritance need the tree anyway. It can be revisited if a project has routes the tree cannot express.

### Ids stay UUIDs chosen by the source
A source without UUIDs derives them deterministically (UUID version 5 from a namespace and its own stable identifier), so that republishing addresses the same page or item. Embedded items carry ids as well, so that they can be read individually. The server does not need to know how.

## Risks / Trade-offs

- [Schemas derived from current renderer data carry the current integration's shape, for example pre-formatted dates] → Accepted for the proof of concept. Each such property is listed as a finding so that it can move to the frontend later.
- [Strict validation rejects content the old site rendered with gaps] → Schemas start permissive (few required properties) and are tightened as findings are resolved.
- [Breaking change for existing tests and fixtures] → The prototype has no users; tests and fixtures are updated in the same change.

## Open Questions

- Whether internal links should later be published as references to page ids, so that a source does not need to know paths.
