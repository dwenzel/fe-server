# Endpoints of other systems

Some content is a browser application that loads JSON from another system, for example a job list from the CMS. The server can fetch that data itself and serve it from its own host. The other system then needs no cross-origin settings, and pages do not contain its address.

```bash
ENDPOINTS=jobs=https://cms.example.org/?type=100,job-filters=https://cms.example.org/?type=200
```

`/endpoints/jobs?category=7` then asks `https://cms.example.org/?type=100&category=7` and returns its JSON with its status. Content uses the local address; each deployment sets where it points.

A [view](/templates/views) answers such an application from the server's own content instead: the source publishes the data with the pages or items, and the set declares the answer the application expects. Then the page works while the other system is slow or down, and the endpoint can go.

A template set can also render pages from an endpoint's records: a [record page](/templates/record-pages) answers an address such as `/careers/ad/job/energy-consultant-48229445` with the record of that key from the kept answer. Configure the endpoints the set's record pages name; for one that is not configured, the server logs a warning when it activates the set, and the record addresses of those pages answer 404.

## Names and addresses

- A name consists of lowercase letters, digits and single hyphens between them.
- An address is absolute, uses `http` or `https` and contains no comma or fragment.
- While endpoints are configured, all paths under `/endpoints/` belong to them. A name that is not configured answers 404, and pages below a top-level page with the slug `endpoints` are not reachable.

## Kept answers

An answer with status 200 is kept per endpoint and query string.

| Age of the kept answer | Behaviour | `X-Cache` |
|---|---|---|
| up to `ENDPOINT_CACHE_LIFETIME` | returned without asking the source | `HIT` |
| up to `ENDPOINT_STALE_LIMIT` | returned; the source is asked once in the background | `STALE` |
| older, or none kept | the request waits for the source | `MISS` |

If the source fails and no usable answer is kept, the server answers 502, or 504 if the source did not answer within `ENDPOINT_TIMEOUT`. A source fails if it does not answer in time, answers with status 500 or above, redirects, sends something other than JSON, or exceeds `ENDPOINT_MAX_SIZE`.

Other answers, such as a 404 with JSON, are returned but not kept.

[Record pages](/templates/record-pages) take their records from the same kept answers. Without a usable answer, their record addresses answer 502 or 504 like the endpoint.

Kept answers live in memory. Their size is limited by `PAGE_CACHE_MAX_SIZE`, counted separately from the page cache, so both together may hold up to twice that value. Publishing content does not clear them. [`GET /api/v1/backend/cache/status`](/operators/page-cache#reading-the-figures) gives their number and size under `endpoints`.

## File paths in answers

The server returns an answer as it receives it. Relative file paths in it, such as `/uploads/photo.jpg`, then point to the server instead of the source, and the server does not deliver them. Let the source give absolute addresses, or serve the application from published content through a [view](/templates/views), whose files are uploaded and served under `/files/`.

## What the source receives

Only the headers `Accept` and `Accept-Language` are passed on, no cookies or credentials. Endpoints that need a login are therefore not supported.

The language is not part of the key under which an answer is kept. An endpoint whose answer depends on the language needs the language in its query string.
