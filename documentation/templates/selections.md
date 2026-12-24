# Selections

A selection is a query in the data of a page or item, such as "the latest six articles". The source writes the query, the server resolves it at each delivery, and the template renders what was picked. The query itself is described for [publishers](/publishers/selections).

## Declaring a selection

The type definition marks the property:

```json
{
  "name": "teaser-list",
  "kind": "item",
  "schema": {
    "type": "object",
    "properties": {
      "headline": { "type": "string" },
      "entries": { "$ref": "selection" }
    }
  },
  "template": "@teaser-list"
}
```

## Rendering the entries

In the template, the property holds the list of picked entries in place of the query:

```handlebars
<h2>{{headline}}</h2>
{{#each entries}}
  <article>
    <h3><a href="{{path}}">{{metadata.title}}</a></h3>
    <p>{{data.description}}</p>
  </article>
{{else}}
  <p>No entries</p>
{{/each}}
```

| Key | Content |
|---|---|
| `id`, `type` | id and type of the picked page or item |
| `data` | its data |
| `metadata`, `path` | pages only: metadata and path |

The slots of picked entries are not part of the list. What a teaser needs should therefore be in the data of the picked type.

A type definition can hand the entries over under another key, as one entry, or in another shape, for patterns that expect their own keys; see [Shaping selections](/templates/types#shaping-selections).

The total number of matches is not available to templates. It is part of the JSON delivery and of the [public query](/reference/api#query).

## Loading more entries in the browser

A browser application can page through a list with the public query, which takes the same filters and order as query parameters:

```
GET /api/v1/query/pages?type=article&order=-date&limit=6&offset=6
```
