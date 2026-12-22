# Items and slots

```json
{
  "id": "55555555-5555-4555-8555-555555555555",
  "type": "list",
  "name": "Latest news",
  "data": { "text": "Latest" },
  "slots": { "entries": [] }
}
```

| Property | Meaning |
|---|---|
| `id` | UUID, required |
| `type` | item type of the template set, required |
| `name` | label for editors and logs |
| `data` | content, valid against the schema of the type |
| `slots` | child items, by the slot names the type defines |

## Slots

A slot is an ordered list. Each entry is one of:

```json
"slots": {
  "main": [
    { "id": "66666666-6666-4666-8666-666666666666", "type": "text", "data": { "text": "Embedded" } },
    { "ref": "33333333-3333-4333-8333-333333333333" }
  ]
}
```

- a complete item, which is **embedded**;
- a **reference** to an independent item.

Slots of pages and items work the same way, and items can be nested to any depth. The order in the list is the order of delivery.

## Embedded items

An embedded item belongs to its holder. It is stored, replaced and removed with it and cannot be written, removed or referenced on its own: a request for its id to the item endpoints is answered with 409 and names the holder.

Use embedded items for content that exists in one place, such as the elements of a page.

## Independent items

An item written through the item endpoints is independent:

| Request | Effect |
|---|---|
| `POST /api/v1/backend/items` | stores the item, replacing one with the same id |
| `PUT /api/v1/backend/items/{id}` | replaces a stored item; 404 if it is not stored |
| `DELETE /api/v1/backend/items/{id}` | removes the item **and every reference to it** |

- It can be referenced from any number of slots and picked by [selections](/publishers/selections).
- A change shows wherever it is used, without publishing any page again.
- It stays stored until it is removed, even if nothing refers to it.

Use independent items for content that appears in several places or in lists, such as news or contacts.

## Rules for references

- A reference must name a stored independent item, or one in the same batch. Otherwise the publication is rejected and names every id that is missing.
- An item must not contain itself, directly or through references.
