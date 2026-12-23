# Compression

The server compresses its responses with brotli or gzip for clients that accept them. Pages, stylesheets and scripts get much smaller this way, usually to a fifth or less.

## What is compressed

- **Compressed:** responses of text-based types, such as HTML, CSS, JavaScript, JSON, SVG and plain text, of at least `COMPRESSION_THRESHOLD` bytes. This covers pages, static files of the template set, endpoints of other systems and the API.
- **Encoding:** brotli when the client accepts it, otherwise gzip. The response names it in `Content-Encoding` and carries `Vary: Accept-Encoding`, so that caches in between keep the variants apart.
- **Not compressed:** images other than SVG, PDF, video, archives and other types that are compressed already; byte ranges (status 206), so that range requests for files work as before; responses to clients that accept neither encoding.

A compressed response carries the entity tag of the uncompressed one as a weak tag (`W/"…"`). Conditional requests work in both forms.

## Pages from the page cache

The [page cache](/operators/page-cache) keeps a compressed copy of a page for each encoding requested for it. The copy is made once, on the first hit in that encoding, and later hits are sent from it without compressing again. Copies are cleared and expire together with their page and count towards `PAGE_CACHE_MAX_SIZE`.

## Settings

| Variable | Default | Purpose |
|---|---|---|
| `COMPRESSION` | `on` | `on` or `off` |
| `COMPRESSION_THRESHOLD` | `1024` | Smallest response in bytes that is compressed |
| `COMPRESSION_LEVEL` | `6` | gzip level from 1 (fastest) to 9 (smallest) for responses compressed as they are sent |

Copies in the page cache always use brotli quality 9 and gzip level 9, since they are made only once.

## Behind a reverse proxy

If the reverse proxy in front of the server compresses responses itself, set `COMPRESSION=off`. The server then sends everything uncompressed and saves the CPU time.

Leaving compression on behind such a proxy does not break anything: proxies pass responses that are already compressed on unchanged. It only compresses twice in places.
