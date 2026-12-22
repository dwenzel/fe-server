# Batches

A batch publishes and removes many pages and independent items in one request:

```bash
curl -X POST http://localhost:8080/api/v1/backend/batch \
  -H 'X-Api-Key: <key>' -H 'Content-Type: application/json' \
  -d '{
    "entries": [
      { "action": "publish", "page": { "id": "…", "isRoot": false, "parent": "…", "slug": "news", "name": "News" } },
      { "action": "publish", "item": { "id": "…", "type": "text", "data": { "text": "…" } } },
      { "action": "remove", "page": "<id>" },
      { "action": "remove", "item": "<id>" }
    ]
  }'
```

An entry that publishes holds the whole page or item; one that removes holds the id.

## Result

A batch that was processed is answered with 200, **also if entries were rejected**. Check `rejected`:

```json
{
  "applied": 1,
  "rejected": 1,
  "results": [
    { "index": 0, "action": "publish", "kind": "page", "id": "2222…", "status": "created", "fingerprint": "sha256:93b0…" },
    { "index": 1, "action": "publish", "kind": "item", "id": "4444…", "status": "rejected", "statusCode": 400,
      "error": "Invalid item",
      "violations": [ { "id": "4444…", "location": "/data/date", "message": "must match format \"date\"" } ] }
  ]
}
```

`results` has one entry per entry sent, in the same order. `status` is `created`, `replaced`, `removed` or `rejected`; a rejected entry has the status code and message the single request would have had.

## Not a transaction

Each entry is applied on its own, like the single request for it. A rejected entry does not stop the others, except that the child of a rejected parent is rejected as well.

## Order

Entries can be sent in any order. The server applies them so that dependencies within the batch are met:

1. published items, each after the items it refers to;
2. published pages, parents before children;
3. removed pages, children before parents;
4. removed items.

A branch of the site can therefore be published or removed in one batch.

## Large publications

The request must not exceed `BODY_LIMIT` of the server, 10 MB by default. A larger one is answered with 413, and nothing is applied.

A source that splits a publication into several batches takes care of the order between them: upload files and send independent items first, and parent pages in the same or an earlier batch than their children.
