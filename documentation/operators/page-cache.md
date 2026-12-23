# Page cache

The server keeps the pages it renders in memory and answers later requests for the same path and format from there. The delivered content is the same as without the cache.

## What is kept

- **Kept:** GET and HEAD requests for page paths without a query string that are answered with status 200, as HTML and JSON separately.
- **Not kept:** requests with a query string, such as searches on [results pages](/templates/search#results-pages), other methods, error pages, the API and static files.

## When it is cleared

The whole cache is cleared after every write that can change a page: pages, independent items and shared documents, sent singly or in a batch, and the activation of a template set. A page rendered while such a write happens is not kept.

An entry also expires after `PAGE_CACHE_LIFETIME` seconds, and at midnight in `TIME_ZONE` at the latest, so that lists relative to the current day stay correct.

When the cache reaches `PAGE_CACHE_MAX_SIZE` megabytes, the pages used least recently are dropped.

## Compressed copies

With [compression](/operators/compression) on, a page is also kept in compressed form, one copy per encoding that clients ask for. The copies count towards `PAGE_CACHE_MAX_SIZE` and are cleared and dropped with their page.

## Checking and switching off

Page responses carry the header `X-Cache` with `HIT` or `MISS`. `PAGE_CACHE=off` switches the cache off; every page response then carries `MISS`.

## Several server processes

The cache belongs to one process and is cleared only by writes to that process. If several processes behind one address serve the same content, set `PAGE_CACHE=off`; otherwise the other processes keep serving outdated pages.

The server sends no `Cache-Control` header for pages. A proxy or content delivery network in front of it that keeps pages by a rule of its own is not told about new content.
