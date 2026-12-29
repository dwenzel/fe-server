# Selections

A selection is a query in the data of a page or item. The server resolves it each time the content is delivered, so a list stays current without being published again. Which properties hold selections is defined by the [type](/templates/types#selections-in-the-data).

```json
"entries": {
  "pick": "pages",
  "type": ["article", "event"],
  "filter": [{ "property": "categories", "in": ["energy"] }],
  "order": [{ "property": "date", "direction": "desc" }],
  "limit": 6
}
```

| Key | Meaning |
|---|---|
| `pick` | `items` or `pages`, required. Of items, only independent ones are picked |
| `type` | one type or a list of types, each including the types derived from it. [Redirect pages](/publishers/pages#redirect-pages) have no type and are never picked by type |
| `ids` | the entries to pick, by id; see below |
| `filter` | conditions that must all hold |
| `order` | properties to order by; `direction` is `asc` (default) or `desc`. Entries without the property come last |
| `limit`, `offset` | section of the result; without a limit, everything is picked |
| `below` | pages only: id of a page; picks only pages below it, at any depth |

A selection needs `type`, `ids` or both.

## Filters

`property` names a property of the data of the picked content, nested ones separated by dots. A filter compares in exactly one way:

```json
{ "property": "category", "equals": "energy" }
{ "property": "category", "in": ["energy", "climate"] }
{ "property": "date", "from": "2027-01-01", "to": "2027-12-31" }
```

Ranges include both bounds, either of which can be left out. If the property holds a list, one matching value is enough.

## Dates relative to today

A bound of a range can be relative to the day of delivery: `{ "today": 0 }` is today, `{ "today": -30 }` thirty days ago. Upcoming events:

```json
"entries": {
  "pick": "pages",
  "type": "event",
  "filter": [{ "property": "startDate", "from": { "today": 0 } }],
  "order": [{ "property": "startDate" }],
  "limit": 4
}
```

The day is taken in the time zone of the server (`TIME_ZONE`). Dates and date-times are compared by day. The number of days is whole. Relative dates are allowed only as `from` and `to`.

## Entries picked by hand

`ids` lists the entries, which are delivered in that order:

```json
"entries": { "pick": "pages", "ids": ["<id of C>", "<id of A>", "<id of B>"] }
```

- Ids that are not stored are left out. They do not make the publication invalid.
- `type`, `filter` and `below` restrict the listed entries, and `order` replaces the listed order.

## Pages in lists of a page

A selection of pages that is delivered as part of a page

- never picks that page itself;
- picks only pages with the same effective locale, if the page has one. Entries listed by `ids` are exempt, so that a page of another language can be shown on purpose.

An item delivered by its own address picks without these two rules.
