# Publishing content

A publisher is the part of a content source, for example a CMS extension, that writes content to the server. It maps the source's own kinds of content to the types of the site's template set and sends pages and items as JSON.

## Principles

- **Data, not markup.** Send values, and nested content as items in slots. Pre-rendered HTML of nested content is not part of the model; editorial rich text is a value like any other.
- **Complete publications.** A publication carries everything needed to deliver the content. The server never calls the source.
- **The source chooses the ids.** Every page and item has a UUID. A source without UUIDs derives them deterministically, for example as UUID version 5 from its own record key, so that a republication replaces the earlier version.
- **Repeatable.** Sending the same publication twice leaves the same state as sending it once.
- **Search follows by itself.** When the site has a [full text search](/operators/search), the server indexes what is published and removes what is removed. A publisher sends nothing extra, and publishing never waits for the search engine.

## Access

All requests go to `/api/v1/backend/` and carry the key of the server in the header `X-Api-Key`. Without it, or with a wrong one, the answer is 401. The [API reference](/reference/api) lists all endpoints.

## Order of work

1. **Read the types.** `GET /api/v1/types` lists the page and item types of the active template set, `GET /api/v1/types/{kind}/{name}` gives the JSON Schema of one. A publisher can validate content against it before sending.
2. **Upload the [files](/publishers/files)** the content refers to, if the server is to deliver them.
3. **Publish [shared data](/templates/shared-data)** the templates need, such as labels, and the [error pages](#error-pages) of the site.
4. **Publish the root page**, then the pages below it. A parent must be stored before its children, or be part of the same [batch](/publishers/batches).
5. **Publish [independent items](/publishers/items#independent-items)** before the pages that refer to them, or in the same batch.
6. **Keep up to date.** Publish what changes, remove what is deleted, and compare with the [publication status](/publishers/targets#publication-status) from time to time.

## Error pages

A source that has its own error pages, for example a "page not found" page maintained by editors, names them in the shared document `errors`. Its keys are HTTP statuses from 400 to 599, its values the ids of published pages:

```bash
curl -X PUT -H 'X-Api-Key: <key>' -H 'Content-Type: application/json' \
  -d '{ "404": "66666666-6666-4666-8666-666666666666" }' \
  'http://localhost:8080/api/v1/backend/shared/errors?locale=en-US'
```

- Like any shared document it is published per locale, or without a locale for every locale that has no document of its own. An answer uses the document of the locale of the nearest page above the requested address.
- The server accepts `errors` whether or not the template set lists it under `shared`. The name is reserved for this meaning.
- Other keys and values are ignored. A named page that is not stored, or that fails to render, is skipped: the answer then uses the error template of the set.
- The named page is published like any page and keeps its own address, where it answers 200. At an unknown address it is shown with the error status, without a redirect.

[Error pages](/templates/error-pages) describes the whole order.

## Success and rejection

A publication is validated completely before anything is changed, and is applied as a whole or not at all. Visitors see the state before or after it, never a mixture.

A rejected publication is answered with 400:

```json
{
  "error": "Invalid page",
  "violations": [
    {
      "id": "44444444-4444-4444-8444-444444444444",
      "location": "/slots/main/0/data/date",
      "message": "must match format \"date\""
    }
  ]
}
```

- `location` is a JSON Pointer into the document sent.
- `id` names the page or item concerned, which can be an item deep in the tree.
- Violations of type, data, slots, parent, locale, assets, navigation and missing files are listed together. A few basic errors, such as a missing or malformed page id or an invalid slug, are answered on their own with `error` only.

| Status | Meaning |
|---|---|
| 200, 201 | Stored; the answer holds the `fingerprint` |
| 204 | Removed |
| 400 | Invalid; nothing was changed |
| 401 | Key missing or wrong |
| 404 | PUT or DELETE of something that is not stored |
| 409 | The item is embedded elsewhere, or the write is meant for another [target](/publishers/targets) |
| 413 | The body is larger than the server accepts |
| 415 | The server does not accept [files](/publishers/files) of this type |

A change is visible on the next request; on every write the server removes from its page cache the pages that show what changed.
