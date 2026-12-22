# Settings

The server is configured with environment variables, read once at start.

## Server

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `8080` | Port the server listens on |
| `HOST` | `0.0.0.0` | Address the server listens on |
| `API_KEY` | `test-api-key` | Key expected in the `X-Api-Key` header of the backend API |
| `TARGET_NAME` | none | Name of the [target](/publishers/targets) this server serves; a write stating another target is refused |
| `BODY_LIMIT` | `10mb` | Largest request body; a larger one is answered with 413 |
| `LOG_LEVEL` | `info` | Lowest level that is logged: `error`, `warn`, `info` or `debug` |
| `LOG_FORMAT` | `json` | Format of the log files: `json`, any other value for plain text |

## Content

| Variable | Default | Purpose |
|---|---|---|
| `CONTENT_DATABASE` | `data/content.sqlite` | SQLite file holding the content; `:memory:` keeps content only while the process runs |
| `LOCALES` | none | Comma-separated locales of the site, such as `de-DE,en-US`; pages with another locale are rejected. Without it, every well-formed locale is accepted |
| `TIME_ZONE` | `UTC` | IANA time zone, such as `Europe/Berlin`, in which templates show date-times and in which a day begins for relative dates and the page cache |

## Template set

| Variable | Default | Purpose |
|---|---|---|
| `TEMPLATE_SET` | the server's `templates/` | Directory of the [template set](/operators/template-sets) |
| `TEMPLATE_BUNDLE` | none | Directory of a frontend build whose `templates/` and `static/` are added to those of `TEMPLATE_SET` |

## Page cache

| Variable | Default | Purpose |
|---|---|---|
| `PAGE_CACHE` | `memory` | `memory` or `off`, see [Page cache](/operators/page-cache) |
| `PAGE_CACHE_LIFETIME` | `86400` | Seconds a page is kept at most |
| `PAGE_CACHE_MAX_SIZE` | `256` | Megabytes the cache holds at most |

## Endpoints of other systems

| Variable | Default | Purpose |
|---|---|---|
| `ENDPOINTS` | none | Comma-separated `name=address` pairs, see [Endpoints](/operators/endpoints) |
| `ENDPOINT_CACHE_LIFETIME` | `300` | Seconds an answer is used without asking its source |
| `ENDPOINT_STALE_LIMIT` | `86400` | Seconds the last good answer is served while the source fails |
| `ENDPOINT_TIMEOUT` | `10` | Seconds to wait for a source |
| `ENDPOINT_MAX_SIZE` | `5` | Megabytes an answer may have |

## Files

| Variable | Default | Purpose |
|---|---|---|
| `FILE_REDIRECTS` | none | Provisional: comma-separated `prefix=base` pairs, see [Images and other files](/operators/files) |

## Tests

| Variable | Default | Purpose |
|---|---|---|
| `TEST_RESET` | off | `true` lets the functional tests clear all content. Set it only for a server used for these tests |

## Invalid values

The server does not start, and names the setting in its log, if `LOCALES`, `TIME_ZONE`, `FILE_REDIRECTS` or one of the `PAGE_CACHE` and `ENDPOINT` settings has a value it cannot use. Numbers in these settings are positive whole numbers.
