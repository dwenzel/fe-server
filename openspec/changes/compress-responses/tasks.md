# Tasks

## 1. Compression on the fly

- [x] 1.1 Add `src/config/compression.js` with `compressionFrom(env)` (`COMPRESSION`, `COMPRESSION_THRESHOLD`, `COMPRESSION_LEVEL`) and an error that names the setting. Unit tests for defaults, `off`, and invalid values.
- [x] 1.2 Add the dependency `compression`. Mount it in `src/server.js` before all routes unless `COMPRESSION=off`, with a filter that excludes status 206 and requests with `Range`. Log the settings at start.
- [x] 1.3 Functional tests:
  - pages, an asset, an endpoint response and an API response are compressed with brotli or gzip as accepted, with `Vary` set;
  - responses without `Accept-Encoding` or below the threshold are not compressed;
  - a JPEG and a PDF are not compressed;
  - a byte range of a file answers 206, uncompressed;
  - `COMPRESSION=off` sends everything uncompressed.

## 2. Compressed copies in the page cache

- [x] 2.1 Extend the page cache entry with copies per encoding. In `src/middleware/pageCache.js`, choose the encoding on a hit, make a missing copy once, send the copy with `Content-Encoding`, `Vary` and a weak `ETag`, and keep sending uncompressed when no encoding is accepted or compression is off.
- [x] 2.2 The memory backend counts copies with their entry. Adding a copy updates the entry within the size limit. Unit tests for size accounting and dropping.
- [x] 2.3 Functional tests:
  - a second hit in the same encoding is served from the copy (`X-Cache: HIT`, `Content-Encoding`);
  - the decompressed body equals the uncompressed one;
  - a write clears the copies;
  - with `COMPRESSION=off`, no copies are kept.

## 3. Documentation

- [x] 3.1 Settings table (in the operator documentation, where the settings now live). A section in the operator documentation on compression, the settings, and `COMPRESSION=off` behind a compressing reverse proxy.
