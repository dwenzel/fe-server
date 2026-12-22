# Type definitions

A type definition describes one type of page or item. It is the contract between the content source, the server and the templates: the server rejects content that does not match it.

Each definition is a JSON file in `types/`:

```json
{
  "name": "news",
  "kind": "item",
  "schema": {
    "type": "object",
    "required": ["title"],
    "properties": {
      "title": { "type": "string" },
      "date": { "type": "string", "format": "date" },
      "text": { "type": "string" }
    },
    "additionalProperties": false
  },
  "template": "@news"
}
```

| Property | Meaning |
|---|---|
| `name` | Name of the type: lowercase letters, digits and hyphens; unique per kind |
| `kind` | `page` or `item` |
| `schema` | JSON Schema of the content's `data`; default: any object |
| `slots` | The slots for child items, see below; default: none |
| `template` | Handle of the template that renders the content |
| `delivery` | `template` (default) or `data`; items only |
| `base` | Name of a type of the same kind this one is derived from |

A set should define the page type `default`, which applies to pages without a type.

## Slots

`slots` has one key per slot. Its value says how the rendered children reach the template of the page or item that holds them:

```json
{
  "name": "two-columns",
  "kind": "item",
  "slots": {
    "left": { "key": "columnLeft", "as": "list", "entryKey": "renderedContent", "entryData": { "label": "data.headline" } },
    "right": { "key": "columnRight", "as": "markup" }
  },
  "template": "@two-columns"
}
```

| Option | Default | Meaning |
|---|---|---|
| `key` | name of the slot | Key in the template's context |
| `as` | `markup` | `markup`: one string with the markup of all children. `list`: a list with one entry per child |
| `entryKey` | `markup` | Lists only: key that holds a child's markup in its entry |
| `entryData` | none | Lists only: further keys of an entry, each with a path to a value of the child: `id`, `type`, or `data` followed by property names. A value the child lacks is left out |

With the definition above, the template of `two-columns` can use:

```handlebars
{{#each columnLeft}}
  <section>{{#if label}}<h3>{{label}}</h3>{{/if}}{{renderedContent}}</section>
{{/each}}
<aside>{{columnRight}}</aside>
```

A slot without children is an empty string or an empty list.

## Derived types

A type can name a `base` of the same kind:

```json
{ "name": "news-press", "kind": "item", "base": "news",
  "schema": { "type": "object", "properties": { "contact": { "type": "string" } } } }
```

- Its data must be valid against the schema of the base **and** its own. A base with `"additionalProperties": false` therefore rejects every property a derived type adds; leave it out in types meant as a base.
- It inherits slots, delivery mode and template unless it states its own.
- A selection of `news` also picks items of `news-press`.

## Items delivered as data

An item type with `"delivery": "data"` needs no template. Its items produce no markup in a page and are always delivered as JSON at `/api/v1/items/<id>`. This serves browser applications that load their configuration or content themselves.

## Selections in the data

A property that holds a [selection](/templates/selections) is declared with a reference:

```json
"properties": {
  "entries": { "$ref": "selection" }
}
```

Only properties at the top level of the data can be selections.

## Images and files

Data refers to a file by an address: an absolute one on another host, or `/files/<digest>/<name>` for a file [uploaded](/publishers/files) to the server. Templates receive the address unchanged and print it like any other value, for example `<img src="{{image.src}}">`.

The schema decides what an address may look like. This accepts both kinds:

```json
"image": {
  "type": "object",
  "required": ["src"],
  "properties": {
    "src": { "type": "string", "pattern": "^(https?://|/files/[0-9a-f]{64}/)" },
    "alt": { "type": "string" }
  }
}
```

## Reading definitions from the server

Definitions of the active set are public:

- `GET /api/v1/types` lists them, optionally with `?kind=page` or `?kind=item`;
- `GET /api/v1/types/item/news` gives one with its schema.

## Changing a type

Stored content is not converted. After a new set is activated, content that does not fit stays stored and is delivered as before; the activation [lists it](/operators/template-sets#content-that-no-longer-fits). Adding an optional property is always safe. For a new required property, publish the content again after activating the set.
