# Proposal

## Why

The server sends HTML, CSS, JavaScript and JSON uncompressed. A request with `Accept-Encoding: gzip, br` gets no `Content-Encoding`.

A browser comparison with the CMS that publishes the same site found:
- the main stylesheet takes 186 KB instead of 26 KB with gzip;
- the HTML of a start page takes 73 KB instead of 17 KB;
- pages were about twice as heavy on mobile, and Lighthouse rated performance at 77–93 against 96–98.

Some deployments compress in a reverse proxy in front of the server, so the server's compression must be possible to switch off.

## What Changes

- **Compressed responses.** The server compresses responses of compressible types (HTML, CSS, JavaScript, JSON, SVG, plain text) with brotli or gzip, whichever the client accepts, preferring brotli. It adds `Vary: Accept-Encoding`.
- **Uncompressed responses.** Clients that accept neither encoding get the uncompressed response. Responses below a size threshold are also sent uncompressed.
- **What is never compressed:** types that are already compressed (images other than SVG, PDF, video, archives), byte-range responses (status 206), and responses that already carry a `Content-Encoding`. Range requests for files keep working as before.
- **Cached pages.** The page cache keeps a compressed copy of a page per encoding, made once when the page is first requested in that encoding. A hit is served without compressing again; the CPU cost per hit stays at about what it is today.
- **Other responses** are compressed as they are sent: static assets of the template set, endpoint proxy responses, API responses and pages that are not cached.
- **Configuration**, global:
  - `COMPRESSION`: `on` (default) or `off`. With `off` the server sends everything uncompressed, for deployments where a reverse proxy compresses.
  - `COMPRESSION_THRESHOLD`: the smallest response, in bytes, that is compressed; default 1024.
  - `COMPRESSION_LEVEL`: the gzip level for responses compressed as they are sent; 1–9, default 6. Cached copies are made once, with brotli quality 9 and gzip level 9.

## Capabilities

### New Capabilities

- `response-compression`: which responses are compressed, how the encoding is chosen, what is never compressed, and the configuration.

### Modified Capabilities

- `page-cache`: a cached page is also kept in compressed form, per encoding, and served compressed on a hit.

## Impact

- **New dependency:** the Express middleware `compression`, which supports brotli and gzip and leaves responses with a `Content-Encoding` alone.
- **Code:**
  - `src/server.js`: the middleware is mounted early, before the routes, unless `COMPRESSION=off`.
  - `src/config/`: a new `compression.js` for the settings.
  - `src/middleware/pageCache.js` and `src/services/cache/`: the compressed copies, with their size counted against `PAGE_CACHE_MAX_SIZE`.
- **Documentation:** README settings table, and a section in the operator documentation on compression and reverse proxies.
- **Tests:** unit tests for the configuration and the encoding choice; functional tests for compressed and uncompressed responses, `Vary`, the threshold, files and byte ranges, cached pages, and `COMPRESSION=off`.
- **Memory:** a cached page may take up to three entries' worth of memory (uncompressed, brotli, gzip). Compressed copies are much smaller than the uncompressed page (about a quarter for HTML), so the total grows by roughly half in the worst case.
- **API contract:** no change in content. `Content-Encoding` and `Vary` are standard HTTP and handled by every client.
