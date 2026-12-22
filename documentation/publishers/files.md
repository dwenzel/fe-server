# Files

Published data refers to an image or a document for download in one of two ways:

- by the **external address** of a file another host delivers. The server passes the address on as published and neither fetches nor checks the file;
- by the address of a **file uploaded to the server**, which then delivers it itself.

Both can be used side by side. This page describes the second way.

## Address of an uploaded file

```
/files/<digest>/<name>
```

- `<digest>` is the SHA-256 of the file's content, as 64 lowercase hexadecimal digits.
- `<name>` is free. It gives the address a readable ending, such as `report.pdf`, and is not checked. The same file can be used under several names.

The source uploads files as they are. The server does not resize or convert images: a source that needs an image in several sizes uploads each size as a file of its own.

## Order of work

### 1. Ask which files are missing

```bash
curl -X POST http://localhost:8080/api/v1/backend/files/missing \
  -H 'X-Api-Key: <key>' -H 'Content-Type: application/json' \
  -d '{ "digests": ["9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08"] }'
```

```json
{ "missing": ["9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08"] }
```

For a single file, `HEAD /api/v1/backend/files/<digest>` answers 200 if the server holds it and 404 if not.

### 2. Upload the missing files

The body is the content of the file, `Content-Type` its media type:

```bash
digest=$(sha256sum report.pdf | cut -d ' ' -f 1)
curl -X PUT "http://localhost:8080/api/v1/backend/files/$digest" \
  -H 'X-Api-Key: <key>' -H 'Content-Type: application/pdf' \
  --data-binary @report.pdf
```

```json
{ "digest": "…", "type": "application/pdf", "size": 48213 }
```

| Status | Meaning |
|---|---|
| 201 | The file is stored |
| 200 | The server already held the file. It keeps the media type of the first upload |
| 400 | The digest is malformed, or the content does not match it |
| 401 | Key missing or wrong |
| 409 | The upload is meant for another [target](/publishers/targets) |
| 413 | The file is larger than `FILE_MAX_SIZE`, 100 MB by default |
| 415 | The media type is not among [`FILE_TYPES`](/operators/files#allowed-types) |

A refused upload stores nothing.

### 3. Publish the documents

```json
{
  "id": "44444444-4444-4444-8444-444444444444",
  "type": "text",
  "data": { "text": "<p>See <a href=\"/files/9f86…0a08/report.pdf\">the report</a>.</p>" }
}
```

A page, item or shared document that refers to a file the server does not hold is refused with 400, so that no published page lacks a file. There is one violation for each reference:

```json
{
  "error": "Invalid item",
  "violations": [
    {
      "id": "44444444-4444-4444-8444-444444444444",
      "location": "/data/text",
      "message": "file 9f86…0a08 is not held by the server; upload it before the document"
    }
  ]
}
```

In a [batch](/publishers/batches), only the entries concerned are rejected. Files are not part of a batch; upload them before it.

## What counts as a reference

`/files/`, 64 lowercase hexadecimal digits and `/`, in any string of the document,

- at the start of the string, or
- after a quote, `=`, `(`, a comma or white space.

This covers a plain address as well as links and images in rich text, `srcset` and `url(…)` in CSS. An address on another host, such as `https://cms.example.org/files/…`, is not a reference.

## Replacing and removing

The address changes with the content. To replace a file, upload the new one and publish the documents with its address.

There is no request to delete a file. The server removes a file no document refers to after a [retention period](/operators/files#removal), 7 days by default, counted from its last upload or from the last change of a document that referred to it. A file can therefore be uploaded some time ahead of its document. If more time may have passed, ask again which files are missing before publishing.
