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
| `GET /api/v1/types` | all type definitions, optionally `?kind=page` or `?kind=item` |
| `GET /api/v1/types/{kind}/{name}` | one type definition with its schema |
| `GET /api/v1/version` | API version, target and active template set |
| `GET /api/v1/health` | `{"status":"healthy"}` |
| `GET /files/{digest}/{name}` | an [uploaded file](/operators/files#uploaded-files) |
| `GET /endpoints/{name}` | JSON of a configured [endpoint of another system](/operators/endpoints) |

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
| `GET`, `PUT`, `DELETE` `/api/v1/backend/shared/{name}` | read, publish or remove a [shared document](/templates/shared-data), optionally `?locale=de-DE` |
| `POST /api/v1/backend/files/missing` | which of a list of [files](/publishers/files) the server does not hold |
| `HEAD /api/v1/backend/files/{digest}` | whether the server holds a file: 200 or 404 |
| `PUT /api/v1/backend/files/{digest}` | [upload a file](/publishers/files#_2-upload-the-missing-files) |
| `POST /api/v1/backend/template-set/activate` | [activate the template set](/operators/template-sets#activating-a-new-version) |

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

## Errors

Errors of the API are JSON objects with `error` and, for invalid content or queries, a list of [`violations`](/publishers/#success-and-rejection). A page that is not found is answered in the format requested, as an error page or as JSON.
