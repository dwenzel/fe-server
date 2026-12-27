# API

This page gives an overview. Requests, answers and schemas are described in the [OpenAPI document](https://github.com/dwenzel/fe-server/blob/main/spec/feServerAPI.yaml) `spec/feServerAPI.yaml`.

All API paths begin with `/api/v1`. Bodies are JSON with `Content-Type: application/json`, except for file uploads.

## Public endpoints

These need no key.

| Request | Answer |
|---|---|
| `GET /{path}` | the page at a path, such as `/` or `/about/team`, as HTML or JSON |
| `GET /api/v1/pages`, `GET /api/v1/items` | all pages, all items, as HTML or JSON |
| `GET /api/v1/pages/{id}`, `GET /api/v1/items/{id}` | one page or item by id, as HTML or JSON |
| `GET /api/v1/query/items`, `GET /api/v1/query/pages` | content picked by type, filter and order, see below |
| `GET /api/v1/search` | hits of a [full text search](/operators/search), see below |
| `GET /api/v1/types` | all type definitions, optionally `?kind=page` or `?kind=item` |
| `GET /api/v1/types/{kind}/{name}` | one type definition with its schema |
| `GET /api/v1/version` | API version, target and active template set |
| `GET /api/v1/health` | `{"status":"healthy"}` |
| `GET /files/{digest}/{name}` | an [uploaded file](/operators/files#uploaded-files) |
| `GET /endpoints/{name}` | JSON of a configured [endpoint of another system](/operators/endpoints) |
| `GET /views/{name}` | JSON answer of a [view](/templates/views) the active set declares, with the query parameters the view accepts |

[HTML or JSON](/content-model#html-or-json) explains how the format is chosen.

## Backend endpoints

These need the header `X-Api-Key`. Writes accept the header [`X-Target`](/publishers/targets).

| Request | Effect |
|---|---|
| `GET /api/v1/backend/pages`, `GET /api/v1/backend/pages/{id}` | read pages as stored |
| `POST /api/v1/backend/pages` | [publish a page](/publishers/pages) |
| `PUT /api/v1/backend/pages/{id}` | replace a stored page |
| `DELETE /api/v1/backend/pages/{id}` | remove a page |
| `GET /api/v1/backend/items`, `GET /api/v1/backend/items/{id}` | read items as stored |
| `POST /api/v1/backend/items` | [publish an independent item](/publishers/items#independent-items) |
| `PUT /api/v1/backend/items/{id}` | replace a stored independent item |
| `DELETE /api/v1/backend/items/{id}` | remove an independent item and the references to it |
| `POST /api/v1/backend/batch` | [publish and remove](/publishers/batches) many entries |
| `GET /api/v1/backend/status` | [publication status](/publishers/targets#publication-status) of everything stored |
| `GET /api/v1/backend/shared` | names and locales of the shared documents |
| `GET`, `PUT`, `DELETE` `/api/v1/backend/shared/{name}` | read, publish or remove a [shared document](/templates/shared-data), optionally `?locale=de-DE`; the name `errors` holds the [error pages](/publishers/#error-pages) of the source |
| `POST /api/v1/backend/files/missing` | which of a list of [files](/publishers/files) the server does not hold |
| `HEAD /api/v1/backend/files/{digest}` | whether the server holds a file: 200 or 404 |
| `PUT /api/v1/backend/files/{digest}` | [upload a file](/publishers/files#_2-upload-the-missing-files) |
| `POST /api/v1/backend/template-set/activate` | [activate the template set](/operators/template-sets#activating-a-new-version) |
| `GET /api/v1/backend/search/status` | [state of the search](/operators/search#status-and-rebuild): engine, backlog, last error |
| `POST /api/v1/backend/search/rebuild` | [rebuild the search index](/operators/search#status-and-rebuild) |
| `GET /api/v1/backend/cache/status` | [figures of the caches](/operators/page-cache#reading-the-figures): entries, bytes, limit, lifetime, and the process memory |

## Query

The public query picks content like a [selection](/publishers/selections), with query parameters:

```
GET /api/v1/query/pages?type=article,event&in.categories=energy&order=-date&limit=6&locale=de-DE
```

| Parameter | Meaning |
|---|---|
| `type` | one or more types, separated by commas; required |
| `eq.<property>` | the property equals the value |
| `in.<property>` | the property equals one of the values; repeat the parameter per value |
| `from.<property>`, `to.<property>` | range, including the bounds |
| `order` | properties separated by commas; a leading `-` orders descending |
| `limit` | number of entries, default 20, at most 100 |
| `offset` | entries to skip, default 0 |
| `below` | pages only: id of a page; picks only pages below it |
| `locale` | pages only: effective locale of the pages |

```json
{ "total": 42, "offset": 0, "limit": 6, "entries": [ … ] }
```

`total` counts all matches. Entries are ordered by id if no order is given. Picking by `ids` and relative dates are available only in selections.

An undefined type is answered with 404; an unknown parameter or a malformed value with 400.

## Search

The full text search is available when the operator has [configured an engine](/operators/search) and the template set has a [search section](/templates/search).

```
GET /api/v1/search?q=heat+pump&locale=de-DE&type=article&category=energy&page=2&size=10
```

| Parameter | Meaning |
|---|---|
| `q` | the search text; required |
| `locale` | search in this locale and in content without one; default all locales |
| `type` | only hits of this type; repeat the parameter for several |
| `section` | only hits below this section start page, by its id |
| `<filter>` | a filter the search section names, such as `category=energy` |
| `page` | page of hits, from 1; default 1 |
| `size` | hits per page; default 10, at most `SEARCH_MAX_PAGE_SIZE` (50) |

```json
{
  "query": { "q": "heat pump", "locale": "de-DE", "type": ["article"], "section": null, "filters": { "category": "energy" } },
  "total": 23,
  "page": 2,
  "size": 10,
  "hits": [
    {
      "kind": "page",
      "id": "…",
      "type": "article",
      "address": "/de/energie/waermepumpen",
      "title": "Wärmepumpen",
      "snippet": "Eine <mark>Wärmepumpe</mark> nutzt …",
      "summary": "…",
      "fields": { "date": "2026-12-01" }
    }
  ],
  "counts": { "type": { "article": 20, "news": 3 }, "category": { "energy": 23 } }
}
```

A hit's `kind` is `page`, `item` or `file`. Independent items have no address. The snippet is HTML with the found words in `<mark>`. `fields` holds the values the search section returns for the type, keyed by their paths (such as `teaser.date`), and file hits carry `referrers`, the pages and items that list the file. A count per value leaves out the filter on that same field, so the counts show what choosing another value would give.

Words are searched as words; operators and syntax of the engine have no effect. The answers carry `Cache-Control: no-store`.

An unknown parameter, a value that is too long, or a page size above the limit is answered with 400 and a message that names it. While search is off or the engine does not answer in time, the answer is 503 without details; the reason is in the server log.

## Errors

Errors of the API are JSON objects with `error` and, for invalid content or queries, a list of [`violations`](/publishers/#success-and-rejection). A page that is not found is answered in the format requested, as an error page or as JSON.
