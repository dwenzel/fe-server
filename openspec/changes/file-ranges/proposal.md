## Why

Two gaps in the delivery and upload of managed files were found while documenting them. Delivery answered a request for a part of a file with the whole file, so a browser cannot seek in a video before it has loaded. And an uploaded JSON file always failed with 400: the server parsed the body as JSON for the API before the files router read the content, so the stored content no longer matched its digest.

## What Changes

- Delivery answers a request for one byte range (`Range: bytes=…`) with status 206 and that part, with `Content-Range`. A range beyond the end of the file is answered with 416. `If-Range` with the file's ETag is respected. Several ranges in one request are answered with the whole file. Every delivery states `Accept-Ranges: bytes`.
- The API's JSON parsing leaves uploads alone, so a file is stored as it is, whatever its media type.

## Capabilities

### New Capabilities

### Modified Capabilities
- `assets`: delivery of managed files answers byte ranges.

## Impact

- `src/routers/filesRouter.js`, `src/services/files/file-store.js`, `src/server.js`.
- OpenAPI: 206 and 416 on `/files/{digest}/{name}`.
- Operator documentation of files.
