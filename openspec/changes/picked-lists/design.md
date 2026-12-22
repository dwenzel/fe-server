# Design

## Context

Selections (`src/services/content/selections.js`) are checked against `SELECTION_SCHEMA` and `checkSelection`, and resolved by `SelectionResolver`. The resolver passes the picked types, including the derived ones, to the repository. The memory repository filters candidates and calls `applySelection`. The SQLite repository translates the selection into SQL. A selection of pages delivered in a page gets the holding page's id (`exclude`) and effective locale (`locale`).

Template helpers are registered from `src/services/templates/handlebars-helpers.js` and `date-helpers.js`. Date helpers take the locale from `@locale` or a `locale` argument. Sets cannot add helpers.

A publisher needs two things for lists an editor fills by hand:
- a static teaser list: pages in a fixed order;
- a single picked page teaser: one page.

It also needs a download list that shows file sizes. It sends the ids of the picked pages in the element's language, and sizes as bytes.

## Goals / Non-Goals

**Goals:**
- A selection that names its entries by id, in the listed order, with the shape of other selections in the delivered content and in templates.
- A listed page is never picked by a selection it holds; the language version of listed pages is the publisher's choice.
- A locale-aware helper for file sizes.

**Non-Goals:**
- `ids` in the public query API. Applications that load lists use types and filters. This can be added later.
- Resolving ids of pages to their translations or fallbacks. The publisher sends the ids of the language versions to show.
- Copies of picked content, or references kept up to date in another way.

## Decisions

### `ids` is a form of selection, not a separate mechanism

A selection gets an optional property `ids`: a non-empty list of distinct UUIDs. The schema requires `type`, `ids` or both (`anyOf`).
- A stated type restricts the listed entries to that type and the types derived from it. Without a type, the resolver passes all types of the picked kind, so both repositories keep their type condition.
- `filter` and `below` restrict the listed entries in the same way.
- `order`, when stated, replaces the listed order; without it the listed order is kept.
- `limit` and `offset` apply to the listed order. `total` counts the listed entries that are held and pass the restrictions, before limit and offset.

*Alternatives:*
- A filter on `id` with an order "as listed". It reuses the filter grammar, but a type stays required, and the publisher does not know the type of a page it only has the id of.
- References resolved at delivery, next to selections. This would need a second mechanism, and templates would get a different shape than for dynamic lists.

### Missing ids are left out silently

A picked page may be removed or not yet published. As with a selection that matches nothing, the content holding the selection is delivered, without the entry. The server does not check at write time that the ids exist: pages may arrive in any order within a batch.

### Holding page and locale

- A page listed in a selection it holds is not picked, as for every selection of pages in a page.
- The locale rule does not apply to listed pages. Which language version to list is the publisher's decision: it follows the fallback settings of the site language. A strict language leaves an untranslated page out. A language with fallbacks lists the page of the fallback language, for example a German page in an English list. Restricting listed pages to the holding page's locale would drop those pages and make every site behave as strict.
- Dynamic selections keep the locale rule.

*Alternatives (decided by the user):*
- The selection carries the accepted locales, and the server checks them. The publisher would send the fallback chain, and the server would repeat logic the CMS owns.
- Keep the locale rule for listed pages. Sites with fallbacks would show fewer entries than the CMS.

### Repositories

- **Memory:** filter the candidates to the listed ids. When no ordering is stated, `applySelection` sorts by the position in the list instead of by id.
- **SQLite:** add `id IN (SELECT value FROM json_each(?))` with the list as JSON. With no ordering stated, join `json_each` and order by its `key`. The primary key serves the lookup. It needs no value table or per-type index, so it is independent of the plans of change `selection-speed`. Whichever of the two is implemented second rebases onto the other. The per-type merge of `selection-speed` does not apply to selections with `ids`.
- The repository contract tests cover both repositories with the same cases.

### `formatFileSize`

`{{formatFileSize size}}`, with optional named arguments:
- `locale`: defaults to `@locale`, as for the date helpers; without both, English.
- `decimals`: at most this many decimals, default 2; trailing zeros are dropped.
- `base`: 1024 (default) or 1000.

The unit is the largest of byte, kilobyte, megabyte, gigabyte and terabyte for which the size is at least one. The number and unit are written with `Intl.NumberFormat` (`style: 'unit'`, `unitDisplay: 'short'`), which gives `1,23 MB` for `de-DE` and `1.23 MB` for `en-US`. With base 1024 the short labels are the same (`kB`, `MB`), as in most CMS output. A value that is not a finite number of zero or more renders as an empty string.

## Risks / Trade-offs

- [The listed order and a stated ordering could be confused] → The spec states that an ordering replaces the listed order. The README gives an example of each.
- [Long lists of ids] → `json_each` takes the list as one parameter, so SQLite parameter limits do not apply. The schema sets no maximum.
- [Units of 1,024 shown as `kB`] → This matches the usual CMS display. Sets that need decimal units pass `base=1000`.

## Migration Plan

Additive. Existing selections and templates behave as before. No stored data changes.

## Open Questions

None.
