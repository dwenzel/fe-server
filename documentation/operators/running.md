# Running the server

## Health and version

Both endpoints need no key:

- `GET /api/v1/health` answers 200 with `{"status":"healthy"}` as long as the process handles requests. It does not check the database or the template set.
- `GET /api/v1/version` gives the API version, the target and the name and version of the active template set.

## Logs

The server logs to the console (standard output), where a container runtime or a process manager collects it. Log files are written only when `LOG_DIRECTORY` names a directory: `combined.log` with all messages and `error.log` with errors only. The server creates the directory if it is missing. The files are not rotated.

`LOG_LEVEL` sets the lowest level that is logged. At `info`, the server logs its settings at start and every write.

## Backup

The content lies in two places, which belong together:

- the file named by `CONTENT_DATABASE`. SQLite keeps recent changes in two further files beside it, with the endings `-wal` and `-shm`;
- the [uploaded files](/operators/files#storage) in `FILES_DIRECTORY`.

To make a copy, stop the server and copy all files that begin with the name of the database, and the directory.

The content can also be restored by uploading the files and publishing everything again from the content source.

## Updating

1. Stop the server and back up the content.
2. Start the new version with the same settings, database, files and template set.
3. Check `/api/v1/version` for the active template set and the log for problems.

## Access

- The backend API (`/api/v1/backend/`) requires the header `X-Api-Key`. There is one key per server instance.
- After `AUTH_FAILURE_LIMIT` failed authentications (default 10) within `AUTH_FAILURE_WINDOW` seconds (default 60), the client address is blocked for that many seconds: its backend requests answer 429 with `Retry-After`, also with the valid key, and the log names the address once. Other addresses and the public endpoints are not affected. Behind a proxy, see [below](#behind-a-reverse-proxy).
- Everything else is public: pages, items, uploaded files, the query endpoints and the type definitions. Do not publish data that must not be read by everyone, even if no template shows it.
- Browsers on other origins may read public content: `GET` and `HEAD` requests outside `/api/v1/backend/`, and their preflight, carry CORS headers for the origins in `CORS_ORIGINS` (default any, `Access-Control-Allow-Origin: *`), never with credentials. The backend API never carries CORS headers, so frontend code on another origin cannot publish or delete content, even with a key. Server-side clients such as the content source are not affected; CORS concerns browsers only.

## Common problems

| Observation | Likely cause |
|---|---|
| Every page answers 404 | No root page is published, or the content database is new, for example because no volume is mounted |
| An unknown address shows a plain page with only the status | The source names no [error page](/templates/error-pages) in `errors`, and the set declares no error template; the log names the step that was missing or failed |
| Publications are rejected with `undefined … type` | The configured template set is not active; see the log at start and `/api/v1/version` |
| The backend API answers 404 for every path | `BACKEND_PORT` is set and the source uses the public port; point it at the backend port |
| The backend API answers 403 | The client address is not in `BACKEND_ALLOWED_ADDRESSES`. Behind a proxy, check `TRUST_PROXY` |
| The backend API answers 429 with `Retry-After` | The client address reached `AUTH_FAILURE_LIMIT` failed authentications; the log names the address. Fix the source's key and wait for `Retry-After`. If the address is that of a reverse proxy, set `TRUST_PROXY` |
| A write answers 409 and names a target | The source is configured for another target than `TARGET_NAME` |
| A batch answers 413 | The request is larger than `BODY_LIMIT` |
| An upload answers 413 or 415 | The file is larger than `FILE_MAX_SIZE`, or its type is not among `FILE_TYPES`. A 413 can also come from a proxy in front of the server |
| Publications are rejected with `file … is not held by the server` | The source did not [upload](/publishers/files) the file first, or it was removed after `FILE_RETENTION` |
| New content does not show | `X-Cache: HIT` on a server with several processes, see [Page cache](/operators/page-cache#several-server-processes) |
| The process ends right after the start | A setting is not valid; the last error in the log names it |

## Security headers

Every response carries headers that limit what browsers do with it:

| Header | Value | Effect |
|--------|-------|--------|
| `X-Content-Type-Options` | `nosniff` | Browsers use the declared media type and do not guess another |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | Links to other sites send only the origin, not the address of the page |
| `X-Frame-Options` | `FRAME_OPTIONS`, default `SAMEORIGIN` | Pages cannot be shown in a frame on another host |
| `Strict-Transport-Security` | `max-age=HSTS_MAX_AGE`, only if set | Browsers use HTTPS only for the host, for that many seconds |

The server sends no `X-Powered-By` header. Uploaded files keep their own headers, see [Uploaded files](#uploaded-files) below.

- A CMS or another tool that shows pages in a frame on its own host needs `FRAME_OPTIONS=off`.
- Set `HSTS_MAX_AGE` only once the host is served over HTTPS for good: browsers keep the rule for that time and cannot be told otherwise. Start with a short time, such as `300`, then raise it to a year (`31536000`). `includeSubDomains` and `preload` concern the whole domain and are not sent.
- If the reverse proxy sets these headers itself, set `SECURITY_HEADERS=off` to avoid duplicates.

### Content Security Policy

When the active set declares a [Content Security Policy](/templates/content-security-policy), every HTML page rendered from it, error pages included, carries the policy with the hashes of the page's inline scripts. JSON answers carry none. `CONTENT_SECURITY_POLICY` chooses how it is sent:

| Value | Header | Effect |
|-------|--------|--------|
| `report-only` (default) | `Content-Security-Policy-Report-Only` | Browsers report violations in the console, and to `CSP_REPORT_URI` if set, and block nothing |
| `enforce` | `Content-Security-Policy` | Browsers block what the policy does not allow |
| `off` | none | No policy is sent |

- Start with `report-only`, watch the reports, and switch to `enforce` when pages report no violations. `off` is the way back if an enforced policy breaks pages.
- `CSP_REPORT_URI` names any collector of reports; the server does not collect them itself.
- The policy of a page is computed when the page is rendered and kept with it in the [page cache](/operators/page-cache); cached and compressed pages are not read again. The mode and the report address are applied when a page is sent, so changing them needs no clearing of the cache.
- `SECURITY_HEADERS=off` does not turn the policy off; a proxy that sets its own policy needs `CONTENT_SECURITY_POLICY=off`.
- The server does not start with another value, and names the setting.

#### Uploaded files

Files uploaded by content sources (`/files/…`) carry a policy of their own, whatever the set declares:

| Files | Policy | Mode |
|-------|--------|------|
| SVG | `default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox` | Always enforced, also with `CONTENT_SECURITY_POLICY=off`: an SVG can hold scripts |
| Others | `default-src 'none'; style-src 'unsafe-inline'; sandbox` | As `CONTENT_SECURITY_POLICY` chooses, with `CSP_REPORT_URI` |

A file opened directly in the browser cannot run scripts or load anything; images, videos and PDFs still display.

## Behind a reverse proxy

Behind a reverse proxy, every request comes from the proxy's address. The server then counts the failed authentications of all clients together, and one client with a wrong key can block the content source. Set `TRUST_PROXY` so that the server takes the client address from `X-Forwarded-For`:

```bash
TRUST_PROXY=10.0.0.5        # the proxy's address
TRUST_PROXY=10.0.0.0/24     # or the network the proxies are in
TRUST_PROXY=1               # or: the first hop is a proxy
```

Name the proxy's address or network rather than `true`. With `true`, every client can choose its address by sending `X-Forwarded-For` itself, and so escape the limit. The limit is kept in memory: each server process counts on its own, and a restart clears the counts.

## Restricting the backend API

Only the content sources need the backend API. Three ways keep everyone else away from it; they can be combined:

- **A port of its own.** With `BACKEND_PORT`, the backend API answers only on that port, at `BACKEND_HOST` (default `HOST`). Bind it to an internal interface (`BACKEND_HOST=127.0.0.1` or a private address) or publish it only on the internal network. On the public port, `/api/v1/backend/` then answers 404. Change the source's address to the backend port at the same time.
- **An address allowlist.** With `BACKEND_ALLOWED_ADDRESSES=10.0.0.0/8,192.0.2.7`, backend requests from other client addresses answer 403 before their key is checked, so they are not counted as failed authentications. Behind a proxy, set `TRUST_PROXY`, or the server sees only the proxy's address.
- **The reverse proxy.** A proxy that serves only the public site can refuse the backend path, for example in nginx:

```nginx
location /api/v1/backend/ {
    allow 10.0.0.0/8;
    deny all;
    proxy_pass http://fortlet:8080;
}
```
