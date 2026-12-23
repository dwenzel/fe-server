## Context

The server sends every response uncompressed. In a comparison with the CMS that publishes the same site, its pages were about twice as heavy on mobile, and Lighthouse rated them lower (77–93 against 96–98).

The load tests also showed how cheap a cached page is today: about 0.3 ms of CPU per hit, single process. Compressing a 70 KB page with gzip at level 6 costs roughly 0.5–1 ms. Compressing every hit anew would therefore cut the cached throughput several times over.

There is one page cache (`src/services/cache/`) with a memory backend that limits the total size of its entries. It is fed by `src/middleware/pageCache.js`, which wraps `res.send` on a miss and answers hits with `res.send(kept.body)`.

## Goals / Non-Goals

**Goals:**
- compressed HTML, CSS, JavaScript, JSON and SVG for clients that accept brotli or gzip;
- cached pages served compressed without compressing again;
- compression that can be switched off for deployments with a compressing reverse proxy;
- files, byte ranges and responses that are already compressed unchanged.

**Non-Goals:**
- precompressed static assets on disk (`.br`/`.gz` files next to the assets). Assets are compressed as they are sent; a precompression step at set activation can follow if measurements show the need.
- `deflate` and `zstd`. Every current browser accepts gzip and brotli.
- compression of uploads or request bodies.

## Decisions

### The `compression` middleware for responses sent on the fly
The Express middleware `compression` (expressjs) does the following:
- chooses between brotli and gzip from `Accept-Encoding`;
- compresses only types the `compressible` database marks as compressible;
- respects a size threshold and adds `Vary: Accept-Encoding`;
- leaves responses alone that already have a `Content-Encoding`.

It is mounted in `src/server.js` before all routes, unless `COMPRESSION=off`.

A filter on top of the default one excludes:
- responses with status 206;
- requests with a `Range` header.

Byte ranges and compression contradict each other, because a range refers to the bytes of the uncompressed file. For files, the typical types (JPEG, PNG, PDF) are not compressible anyway. An SVG requested without a range is compressed like any text.

**Alternative:** our own middleware on `zlib`. More code for the same behaviour, and the edge cases (streams, `HEAD`, `Content-Length`, `Vary`) are already solved in the package. It is maintained by the Express project.

### Settings
| Setting | Values | Default |
|---|---|---|
| `COMPRESSION` | `on`, `off` | `on` |
| `COMPRESSION_THRESHOLD` | bytes, whole number ≥ 0 | 1024 |
| `COMPRESSION_LEVEL` | gzip level 1–9 for responses compressed on the fly | 6 |

Brotli on the fly uses the package's default quality, 4. That is about as fast as gzip 6 and compresses better. The defaults suit a server without a proxy. Behind a compressing proxy, `COMPRESSION=off` avoids compressing twice and frees the CPU.

Reading and validating the settings follows `src/config/page-cache.js`: a `compressionFrom(env)` that names the faulty setting in its error.

### Compressed copies in the page cache
A cache entry today is `{ body, contentType }`. It gets an optional map of copies per encoding: `{ body, contentType, encoded: { br?, gzip? } }`.

On a hit, the middleware chooses the encoding from `Accept-Encoding` with the same preference as the package (brotli before gzip, and none below the threshold):
- **Copy present:** the response is sent with `Content-Encoding`, `Vary: Accept-Encoding` and the copy as body. The `compression` middleware leaves it alone because of the `Content-Encoding`.
- **Copy missing:** the page is compressed once with `zlib`, asynchronously in Node's thread pool, so the event loop is not blocked. It uses brotli quality 9 or gzip level 9. The copy is added to the entry and the response sent from it. If compressing fails, the page is sent uncompressed.

  *As built:* brotli quality 11 was measured on a 74 KB start page at about 460 ms (emulated amd64 in the development container), quality 9 at 9 ms, for 10.4 KB against 11.4 KB. Quality 11 would block a request for far too long after every write, so quality 9 is used.
- **No accepted encoding:** the uncompressed body is sent, as today.

The miss itself (first rendering) is compressed on the fly by the middleware, like any other response. The cache stores the uncompressed body, as today.

**Lazy, not at store time:** copies are made on the first hit in an encoding, not when a page is stored. A page that is never requested again costs nothing, and only the encodings that clients actually use are made.

**Size:** the memory backend counts the copies with their entry. Adding a copy calls `set` again with the larger entry, so the usual dropping of the least recently used entries applies. Copies are cleared and expire with their entry, because they are part of it.

**Alternative:** keep compressed copies as separate cache keys (`key + ':br'`). Simpler storage, but the copies would have to be cleared, aged and dropped separately from their page, and could outlive it.

### Entity tags
Express sets an `ETag` from the uncompressed body. A compressed representation is a different set of bytes, so it must not carry the same strong tag. Compressed responses get the tag of the uncompressed body as a weak tag (`W/"…"`): the content is equivalent, but the bytes are not identical. Conditional requests keep working.

*As built:* Express's default tags are weak already, so this changes something only where an application sets strong tags (`app.set('etag', 'strong')`). The copies in the page cache carry the weak tag of their uncompressed body.

### Choosing the encoding for cached copies
The page cache chooses the encoding the same way as the middleware: the highest quality in `Accept-Encoding`, and brotli before gzip on a tie. Express's `req.acceptsEncodings` breaks ties by the order in the header instead (`gzip, deflate, br` would give gzip), so the choice is made by a small function of its own (`chosenEncoding`).

## Risks / Trade-offs

- **CPU on misses and assets:** compressing on the fly costs CPU for every miss and every asset request. Assets are usually cached by browsers and proxies; misses are rendered anyway, which costs more than compressing. → Measure again with the load tests of the test project after implementation.
- **Memory:** in the worst case a cached page takes its own size plus about a quarter for the brotli copy and a third for the gzip copy. → The size limit of the memory backend still applies. Entries are dropped earlier, not memory exceeded.
- **Behind a proxy that compresses too:** without `COMPRESSION=off`, the proxy receives compressed responses. Most proxies pass them on unchanged, which is correct, so the setting avoids double work but is not required for correct output. → Documented in the operator documentation.
- **Range and SVG:** a range request for an SVG is answered uncompressed, which is the correct behaviour for ranges.

## Open Questions

None. Precompressed assets can be proposed separately if load tests show that compressing them on the fly costs too much.
