# Design

## Context

- The server already sends some paths elsewhere: file redirects (`FILE_REDIRECTS`) answer with a 307 and never fetch anything. They are mounted after the set's static files and before the API and the pages.
- `page-cache` introduces a cache backend interface (`get`, `set`, `clear`) with a memory backend limited in size. This change is implemented after it and uses it.
- Node 22.13 or later ships `fetch` and `AbortSignal.timeout`, so no HTTP client library is needed.

## Goals / Non-Goals

**Goals:**
- A browser application on the server's own host can load JSON from another system, without cross-origin setup in that system.
- The source is asked at most once per lifetime and query, and a failing source does not break the application while a recent answer exists.

**Non-Goals:**
- Fetching on a schedule. Answers are refreshed when they are requested after their lifetime, which keeps the endpoints in use current without knowing their queries in advance.
- Methods other than GET and HEAD; credentials or API keys for sources; formats other than JSON.
- Keeping answers across restarts (a file backend), or sharing them between processes.
- Endpoints declared by the template set or by content: addresses of other systems depend on the deployment.

## Decisions

### Fixed prefix `/endpoints/<name>`

Endpoints are named, and their path is fixed. The local address is then stable across deployments: a mapping writes `/endpoints/jobs`, and each deployment sets where `jobs` points.

The router is mounted after the static files and the file redirects, and before the API and the pages. It answers only names that are configured, plus a 404 for other names under the prefix. A page with the slug `endpoints` at the top level is not reachable while endpoints are configured; the README says so.

Alternative considered: free prefixes as in `FILE_REDIRECTS`. Rejected: an address that differs per deployment would leak into content.

### Address and query

The source address may carry its own query (`/?type=100`). The request's query parameters are appended in the order given, as `URLSearchParams` would; nothing is removed or overridden. The kept answer's key is the name plus the request's raw query string, so `?a=1&b=2` and `?b=2&a=1` are kept apart. That is cheap and never wrong.

### Keeping, refreshing, falling back

An entry holds the body, its content type, the time it was fetched and the time it expires.

| State of the entry | Answer | Source |
|---|---|---|
| Within its lifetime | The entry | Not asked |
| Past its lifetime, but within the stale limit | The entry | One background refresh per key, shared by all requests during it; the entry is replaced on success and kept on failure |
| Missing, or past the stale limit | Waits for the source | On success, the answer is kept and returned; on failure, 502, or 504 on a timeout |

Requests that arrive together for a missing entry share one source request. The pending fetches are kept in a `Map` of key to promise.

Entries are stored with the stale limit as their time to live, so the backend drops them after it. They are dropped earlier only when the size limit needs room.

### What crosses the boundary

- **To the source:** only `Accept` and `Accept-Language`, plus a `User-Agent` naming the server. `redirect: 'manual'`, so a redirect is a failure. `AbortSignal.timeout(ENDPOINT_TIMEOUT)`.
- **Back to the browser:** the status, the body and `Content-Type`, plus `X-Cache: HIT`, `STALE` or `MISS`.
- **Size:** the body is read in chunks and the fetch is aborted once it passes `ENDPOINT_MAX_SIZE`, so a large answer never sits in memory whole.

The addresses come only from the configuration, not from the request, so the server cannot be used to reach arbitrary hosts.

### Settings

`src/config/endpoints.js` parses `ENDPOINTS` in the style of `src/config/file-redirects.js`, together with the four numeric settings, and throws named errors. The defaults are:

| Setting | Default |
|---|---|
| `ENDPOINT_CACHE_LIFETIME` | 300 seconds |
| `ENDPOINT_STALE_LIMIT` | 86400 seconds |
| `ENDPOINT_TIMEOUT` | 10 seconds |
| `ENDPOINT_MAX_SIZE` | 5 MB |

The endpoint answers use their own memory backend instance, with the same size limit setting as the page cache (`PAGE_CACHE_MAX_SIZE`). Page writes clear the page cache but not these answers.

## Risks / Trade-offs

- [Answers that depend on the visitor (language, login)] → Only `Accept-Language` is passed on, and it is not part of the key. Endpoints whose answers differ by language need the language in their query; the README says so. Endpoints that need a login are out of scope.
- [Many distinct query strings fill memory] → Bounded by the backend's size limit, least recently used dropped first.
- [Data up to the lifetime old] → This is the purpose; the lifetime is configurable, and 0 is not allowed. A source that must always be current is not a candidate for the proxy.
- [A slow source holds a request for up to the timeout] → Only when nothing is kept. Later requests share the same fetch.

## Migration Plan

Without `ENDPOINTS` nothing changes. A deployment adds the endpoints, and the content (or its mapping) switches to the local addresses.
