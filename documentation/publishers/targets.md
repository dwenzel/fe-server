# Targets and status

## Targets

A server instance serves one target, such as `preview` or `production`. A source publishes to each target separately, with the address and key of each.

To prevent content from reaching the wrong target, state its name in the header `X-Target`:

```bash
curl -X POST -H 'X-Api-Key: <key>' -H 'X-Target: preview' …
```

If the name differs from the server's `TARGET_NAME`, or the server has none, the write is answered with 409 and nothing is applied:

```json
{ "error": "This server is the target \"production\"; the request is meant for \"preview\". Nothing was applied.", "target": "production" }
```

A batch is refused as a whole. A write without the header is processed.

`GET /api/v1/version` gives the target's name and the active template set without a key.

## Publication status

The server records when each page and independent item was last published, and a fingerprint of its content. One request gives both for everything stored:

```bash
curl -H 'X-Api-Key: <key>' http://localhost:8080/api/v1/backend/status
```

```json
{
  "target": "production",
  "pages": [ { "id": "…", "publishedAt": "2026-12-20T10:00:00.000Z", "fingerprint": "sha256:3f2a…" } ],
  "items": [ { "id": "…", "publishedAt": "2026-12-20T10:00:00.000Z", "fingerprint": "sha256:9b1c…" } ]
}
```

Embedded items are part of their holder and not listed. Shared documents are not listed either; `GET /api/v1/backend/shared` gives their names and locales.

## Finding differences

The fingerprint is also part of the answer to every publication. It is the SHA-256 of the published document in a canonical form, in which object keys are sorted at every depth, and stays the same for identical content. A source that keeps the fingerprints it received can compare them with the status:

- an id missing in the status needs to be published;
- an id the source no longer knows needs to be removed;
- another fingerprint means that the target holds another version.

Content stored by a server version that did not record publications has `null` for both values.
