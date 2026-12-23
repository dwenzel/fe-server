## ADDED Requirements

### Requirement: Compressed copies of cached pages
When compression is on, the page cache SHALL keep a compressed copy of a cached page for each encoding requested for it (brotli, gzip). It SHALL make the copy at most once per entry and encoding, and serve later hits in that encoding from it without compressing again. A copy SHALL be cleared, expire and count against the size limit together with its entry.

#### Scenario: Second hit in the same encoding
- **GIVEN** a page in the cache and a first request for it with `Accept-Encoding: br`
- **WHEN** a second request with `Accept-Encoding: br` arrives
- **THEN** it is served from the kept brotli copy, with `X-Cache: HIT` and `Content-Encoding: br`

#### Scenario: Write clears the copies
- **GIVEN** a page kept with a gzip copy
- **WHEN** a page is written
- **THEN** the next request in gzip renders the page again and carries `X-Cache: MISS`

#### Scenario: Compression off
- **GIVEN** `COMPRESSION=off`
- **WHEN** a page is served from the cache
- **THEN** no compressed copy is kept and the response is not compressed
