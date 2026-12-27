# Type definitions

A type definition describes one type of page or item. It is the contract between the content source, the server and the templates: the server rejects content that does not match it.

Each definition is one file in `types/`, in YAML or JSON (see [File formats](/templates/#file-formats)). `types/item-news.yaml`:

```yaml
# A news item: title, date and text
name: news
kind: item
schema:
  type: object
  required: [title]
  properties:
    title: { type: string }
    date: { type: string, format: date }
    text: { type: string }
  additionalProperties: false
template: "@news"
```

The same definition as `types/item-news.json`:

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

The further examples on this page are written in JSON; YAML works the same way.

| Property | Meaning |
|---|---|
| `name` | Name of the type: lowercase letters, digits and hyphens; unique per kind |
| `kind` | `page` or `item` |
| `schema` | JSON Schema of the content's `data`; default: any object |
| `slots` | The slots for child items, see below; default: none |
| `selections` | How templates receive the selections in the data, see [Shaping selections](#shaping-selections); default: as picked |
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
| `entryBase` | none | Lists only: each entry starts from a copy of an object of the child: `data` or `data` followed by property names. The markup and `entryData` are set over it |
| `entryData` | none | Lists only: further keys of an entry, each with a path to a value of the child: `id`, `type`, or `data` followed by property names. A key may name a nested position with dots, such as `meta.kind`. A value the child lacks is left out |

With the definition above, the template of `two-columns` can use:

```handlebars
{{#each columnLeft}}
  <section>{{#if label}}<h3>{{label}}</h3>{{/if}}{{renderedContent}}</section>
{{/each}}
<aside>{{columnRight}}</aside>
```

A slot without children is an empty string or an empty list.

A pattern that expects each entry to be the child's data, such as a list of contact cards, gets it with `entryBase`:

```json
"slots": { "contacts": { "as": "list", "entryBase": "data", "entryKey": "renderedContent" } }
```

Each entry of `contacts` then holds the contact's data, for example `name` and `email`, and its markup under `renderedContent`.

## Derived types

A type can name a `base` of the same kind:

```json
{ "name": "news-press", "kind": "item", "base": "news",
  "schema": { "type": "object", "properties": { "contact": { "type": "string" } } } }
```

- Its data must be valid against the schema of the base **and** its own. A base with `"additionalProperties": false` therefore rejects every property a derived type adds; leave it out in types meant as a base.
- It inherits slots, selection bindings, delivery mode and template unless it states its own.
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

## Shaping selections

By default a template receives a selection as a list of entries with `id`, `type`, `data`, and for pages `metadata` and `path` (see [Rendering the entries](/templates/selections#rendering-the-entries)). A pattern written for another source often expects other keys, for example a teaser list that reads `records` with `headline`, `url` and `kicker.docType` at the top of each entry. `selections` shapes the entries for such a pattern, so the set can use it without copying its markup. [Views](/templates/views) shape the entries of a JSON answer for browser applications by the same rules:

```json
{
  "name": "teaser-list",
  "kind": "item",
  "schema": { "type": "object", "properties": { "entries": { "$ref": "selection" } } },
  "selections": {
    "entries": {
      "key": "records",
      "entryBase": "data.teaser",
      "entryData": { "url": "path", "kicker.docType": "data.teaser.docType" }
    }
  },
  "template": "@teaser-list"
}
```

For a picked page whose `data.teaser` holds `headline` and `picture`, the template receives under `records` an entry `{ "headline": …, "picture": …, "url": "/news/x", "kicker": { "docType": … } }`, and nothing under `entries`.

| Option | Default | Meaning |
|---|---|---|
| `key` | name of the property | Key in the template's context |
| `as` | `list` | `list`: all entries in order. `one`: the first entry alone; the key is left out when nothing is picked |
| `entryBase` | none | Each entry starts from a copy of an object of the picked entry |
| `entryData` | none | Further keys of each entry, each with a path to a value of the picked entry. A key may name a nested position with dots. A value the picked entry lacks is left out |

Paths are `id`, `type`, `path`, or `data` or `metadata` followed by property names. Items have no `path` and `metadata`. Entry values are set over the base; a base that is missing or not an object gives entries with the entry values only. Without `entryBase` and `entryData` an entry keeps its default shape and only `key` and `as` apply.

A binding only moves values. Choosing between values, such as a fallback from one selection to another, stays in the template; values are formatted when they are published. Bindings apply to templates only: the JSON delivery of content holds its selections unshaped.

The server rejects the type definitions when a binding names a property the schema does not declare as a selection, or states an unknown form, an empty key or a path outside those above.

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
