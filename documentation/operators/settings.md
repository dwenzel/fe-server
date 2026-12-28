# Settings

The server is configured with environment variables, read once at start.

## Server

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `8080` | Port the server listens on |
| `HOST` | `0.0.0.0` | Address the server listens on |
| `BACKEND_PORT` | none | A port of its own for the backend API. With it, `/api/v1/backend/` answers 404 on `PORT`, and this port serves only the backend API and the health endpoint. Must differ from `PORT`. See [Restricting the backend API](/operators/running#restricting-the-backend-api) |
| `BACKEND_HOST` | `HOST` | Address the backend port listens on, such as `127.0.0.1` or an internal network address; only with `BACKEND_PORT` |
| `BACKEND_ALLOWED_ADDRESSES` | none | Comma-separated addresses and CIDR ranges (IPv4 and IPv6) that may use the backend API; requests from other client addresses answer 403 before the key is checked. The client address follows `TRUST_PROXY` |
| `API_KEY` | none, required | Key expected in the `X-Api-Key` header of the backend API. At least 32 characters, for example from `openssl rand -hex 32`. The server does not start without it or with a shorter one (except with `NODE_ENV=test`, where tests set their own) |
| `AUTH_FAILURE_LIMIT` | `10` | Failed authentications at the backend API from one client address within `AUTH_FAILURE_WINDOW` after which that address is blocked: every backend request from it answers 429 with `Retry-After`, also with the valid key. `0` turns the limit off |
| `AUTH_FAILURE_WINDOW` | `60` | Seconds in which failures are counted, and seconds an address stays blocked |
| `TRUST_PROXY` | off | Reverse proxies trusted to name the client address in `X-Forwarded-For`: `true`, a number of hops, or a comma-separated list of addresses, CIDR ranges or `loopback`, `linklocal`, `uniquelocal`. Without it, the address of the connection is used. See [Behind a reverse proxy](/operators/running#behind-a-reverse-proxy) |
| `CORS_ORIGINS` | `*` | Origins whose browser code may read public content (`GET`, `HEAD` outside `/api/v1/backend/`): `*` for any, a comma-separated list such as `https://www.example.org,https://app.example.org` (scheme, host and optional port, no path), or `off` for none. The backend API never allows cross-origin requests. An invalid value prevents the start |
| `TARGET_NAME` | none | Name of the [target](/publishers/targets) this server serves; a write stating another target is refused |
| `BODY_LIMIT` | `10mb` | Largest JSON request body; a larger one is answered with 413. File uploads have their own limit, `FILE_MAX_SIZE` |
| `LOG_LEVEL` | `info` | Lowest level that is logged: `error`, `warn`, `info` or `debug` |
| `LOG_FORMAT` | `json` | Format of the log files: `json`, any other value for plain text |
| `LOG_DIRECTORY` | none | Directory for the log files `combined.log` and `error.log`. Without it the server logs to the console only |

## Content

| Variable | Default | Purpose |
|---|---|---|
| `CONTENT_DATABASE` | `data/content.sqlite` | SQLite file holding the content; `:memory:` keeps content only while the process runs |
| `LOCALES` | none | Comma-separated locales of the site, such as `de-DE,en-US`; pages with another locale are rejected. Without it, every well-formed locale is accepted. The order is the order of language menus |
| `TIME_ZONE` | `UTC` | IANA time zone, such as `Europe/Berlin`, in which templates show date-times and in which a day begins for relative dates and the page cache |

## Template set

| Variable | Default | Purpose |
|---|---|---|
| `TEMPLATE_SET` | the server's `templates/` | Directory of the [template set](/operators/template-sets) |
| `TEMPLATE_BUNDLE` | none | Directory of a frontend build whose `templates/` and `static/` are added to those of `TEMPLATE_SET` |
| `VIEW_MAX_ITEMS` | `2000` | Most entries a [view](/templates/views) answers. A set whose view has a higher `limit` is not activated; a view without a limit answers at most this many. A value that is not a positive whole number prevents the start |

## Page cache

| Variable | Default | Purpose |
|---|---|---|
| `PAGE_CACHE` | `memory` | `memory` or `off`, see [Page cache](/operators/page-cache) |
| `PAGE_CACHE_LIFETIME` | `86400` | Seconds a page is kept at most |
| `PAGE_CACHE_MAX_SIZE` | `256` | Megabytes the cache holds at most |

## Caching in browsers

| Variable | Default | Purpose |
|---|---|---|
| `CLIENT_CACHE_PAGE_MAX_AGE` | `0` | Seconds browsers may keep pages and views without a lifetime of their own; `0` sends `no-cache`. See [Caching in browsers](/operators/client-caching) |
| `CLIENT_CACHE_SHARED_MAX_AGE` | none | Seconds for shared caches (`s-maxage`) on pages and views |
| `CLIENT_CACHE_ASSET_MAX_AGE` | `31536000` | Seconds for static files of the set addressed with the current set hash |

## Compression

| Variable | Default | Purpose |
|---|---|---|
| `COMPRESSION` | `on` | `on` or `off`; `off` when a reverse proxy compresses, see [Compression](/operators/compression) |
| `SECURITY_HEADERS` | `on` | `on` or `off`. With `on`, every response carries `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin` and the headers below; `off` leaves them to a reverse proxy. See [Security headers](/operators/running#security-headers) |
| `FRAME_OPTIONS` | `SAMEORIGIN` | `X-Frame-Options`: `SAMEORIGIN` (pages may be framed only by pages of the same origin), `DENY`, or `off` if pages are shown in a frame on another host |
| `HSTS_MAX_AGE` | none | Seconds for `Strict-Transport-Security: max-age=…`, for a proxy that does not set it; unset or `0`: not sent |
| `CONTENT_SECURITY_POLICY` | `report-only` | `off`, `report-only` or `enforce`: how the Content Security Policy the set declares is sent with pages. `report-only` sends `Content-Security-Policy-Report-Only`, `enforce` sends `Content-Security-Policy`. See [Content Security Policy](/operators/running#content-security-policy) |
| `CSP_REPORT_URI` | none | Address browsers send violation reports to (`report-uri` of the policy) |
| `COMPRESSION_THRESHOLD` | `1024` | Smallest response in bytes that is compressed |
| `COMPRESSION_LEVEL` | `6` | gzip level from 1 to 9 for responses compressed as they are sent |

## Endpoints of other systems

| Variable | Default | Purpose |
|---|---|---|
| `ENDPOINTS` | none | Comma-separated `name=address` pairs, see [Endpoints](/operators/endpoints) |
| `ENDPOINT_CACHE_LIFETIME` | `300` | Seconds an answer is used without asking its source |
| `ENDPOINT_STALE_LIMIT` | `86400` | Seconds the last good answer is served while the source fails |
| `ENDPOINT_TIMEOUT` | `10` | Seconds to wait for a source |
| `ENDPOINT_MAX_SIZE` | `5` | Megabytes an answer may have |

## Files

See [Images and other files](/operators/files).

| Variable | Default | Purpose |
|---|---|---|
| `FILES_DIRECTORY` | `files` next to `CONTENT_DATABASE` | Directory of the uploaded files |
| `FILE_MAX_SIZE` | `100` | Megabytes an uploaded file may have |
| `FILE_TYPES` | images, PDF, office documents, ZIP, audio, video | Comma-separated media types that may be uploaded, such as `image/jpeg,application/pdf`, see [Allowed types](/operators/files#allowed-types) |
| `FILE_RETENTION` | `7` | Days a file is kept that no document refers to |

## Search

See [Full text search](/operators/search).

| Variable | Default | Purpose |
|---|---|---|
| `SEARCH_ENGINE` | `off` | `off`, `sqlite` (built in) or `solr` |
| `SEARCH_SOLR_URL` | none | Address of the Solr core, such as `http://solr:8983/solr/fortlet`; required for `solr` |
| `SEARCH_SOLR_USER`, `SEARCH_SOLR_PASSWORD` | none | Basic authentication at Solr; both or neither |
| `SEARCH_TIMEOUT` | `2000` | Milliseconds a request to the engine may take |
| `SEARCH_MAX_QUERY_LENGTH` | `200` | Characters a search text or filter value may have |
| `SEARCH_MAX_PAGE_SIZE` | `50` | Hits a query may ask for per page |
| `SEARCH_BATCH_SIZE` | `50` | Documents sent to the engine at once |

## Tests

| Variable | Default | Purpose |
|---|---|---|
| `TEST_RESET` | off | `true` lets the functional tests clear all content. Set it only for a server used for these tests |

## Invalid values

The server does not start, and names the setting in its log, if `LOCALES`, `TIME_ZONE` or one of the `PAGE_CACHE`, `CLIENT_CACHE`, `COMPRESSION`, `ENDPOINT`, `FILE` and `SEARCH` settings has a value it cannot use. Numbers in these settings are positive whole numbers, except `COMPRESSION_THRESHOLD` and the `CLIENT_CACHE` settings, which may be 0, and `COMPRESSION_LEVEL`, which is 1 to 9.
