# Page cache

The server keeps the pages it renders in memory and answers later requests for the same path and format from there. The delivered content is the same as without the cache.

## What is kept

- **Kept:** GET and HEAD requests for page paths without a query string that are answered with status 200, as HTML and JSON separately; answers of [views](/templates/views) with status 200, per view and query string, with the parameters in any order; each address of a [record page](/templates/record-pages) on its own.
- **Not kept:** other requests with a query string, such as searches on [results pages](/templates/search#results-pages), other methods, error pages, the API and static files.

## What a write removes

While a page or a view answer is rendered, the server notes what it reads: the page and its items, the items and pages it shows by id, the entries a selection lists by id, the types a selection without listed ids can pick, the menus it shows and the shared documents it uses. A write removes only the kept pages that read something the write changed, before it is answered; the others stay.

| Write | Removed |
|---|---|
| A page's content, with the same navigation and place in the tree | The page, and the pages that show it: by id, in a selection that lists it, or in a selection of its type that lists no ids |
| A page's navigation: menu title, position, hidden, section, list menus, the name or title used as menu title, or a value the set's menus show | As above, and the pages whose menus or breadcrumbs show the page, including the pages below it |
| A page's `translationOf` | As above, and the pages whose language menus list the translation group it leaves or joins |
| A page created, removed or moved, a changed address segment or locale, a changed root page | All pages, as addresses, menus and the locale of the pages below can change anywhere |
| An independent item | The pages that show it by reference or in a selection that lists it, and the pages whose selections without listed ids can pick items of its type, old and new |
| A shared document | The pages that used that document in that locale; a document without locale also reaches the pages whose locale has none of its own |
| Activating a template set | All pages |

Writes count the same whether sent singly or in a batch. A page rendered while a write happens is not kept if it read something that write changed; pages that did not are kept.

With `LOG_LEVEL=debug`, every write logs how many pages it removed, for example `Page cache: replacePage removed 3 entries (4 tags)`; `all` stands for a write that removes everything.

## When an entry expires

An entry also expires after `PAGE_CACHE_LIFETIME` seconds, and at midnight in `TIME_ZONE` at the latest, so that lists relative to the current day stay correct.

The address of a record page expires no later than the [endpoint](/operators/endpoints#kept-answers) answer it was rendered from. An address rendered from an answer past `ENDPOINT_CACHE_LIFETIME` is not kept. Like other pages, record addresses are removed when their page is written.

When the cache reaches `PAGE_CACHE_MAX_SIZE` megabytes, the pages used least recently are dropped.

## Compressed copies

With [compression](/operators/compression) on, a page is also kept in compressed form, one copy per encoding that clients ask for. The copies count towards `PAGE_CACHE_MAX_SIZE` and are removed and dropped with their page. So does what a page read, a few bytes per page or item it shows.

## Checking and switching off

Page responses carry the header `X-Cache` with `HIT` or `MISS`. `PAGE_CACHE=off` switches the cache off; every page response then carries `MISS`.

## Reading the figures

`GET /api/v1/backend/cache/status`, with the API key, tells how much the caches hold:

```json
{
  "page": { "backend": "memory", "entries": 1730, "tags": 5210, "bytes": 116080000, "maxBytes": 268435456, "lifetime": 86400, "writes": 42, "lastWrite": { "cause": "write", "all": false, "tags": 2, "removed": 3 } },
  "endpoints": { "backend": "memory", "entries": 4, "tags": 0, "bytes": 81200, "maxBytes": 268435456, "lifetime": 300 },
  "memory": { "rss": 402653184, "heapTotal": 310378496, "heapUsed": 287309824, "external": 3145728 }
}
```

- `page` is the page cache, `endpoints` the [kept answers of endpoints](/operators/endpoints#kept-answers); a cache that is off is `null`.
- `bytes` is what counts against the limit `maxBytes`: the pages, their compressed copies and what they read. `lifetime` is in seconds. `writes` counts the content writes since the start, and `lastWrite` tells what the last one removed.
- `memory` is the memory of the whole server process, in bytes. The counted bytes are not heap bytes: text with characters outside Latin-1 can take up to twice its counted size on the heap, and the process holds more than the caches (the content database, the search, the templates). Compare `heapUsed` with `bytes` to see how much the caches take in practice.

When sizing the memory of a container, note that the endpoint cache has its own limit of the same size: with endpoints configured, both caches together may hold up to twice `PAGE_CACHE_MAX_SIZE`.

## Several server processes

The cache belongs to one process and is cleared only by writes to that process. If several processes behind one address serve the same content, set `PAGE_CACHE=off`; otherwise the other processes keep serving outdated pages.

What browsers and proxies may keep is set separately, with the `Cache-Control` header, see [Caching in browsers](/operators/client-caching). The page cache keeps the lifetime of a page with it, so a page from the cache carries the same header.
