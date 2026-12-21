# Design

## Context

See proposal.md, Why. The server mounts, in this order: the template set endpoint of the backend API, the set's static files under its public path (a missing file there answers 404, no page is resolved), the API under `/api/v1`, and the pages router at `/`. Settings are environment variables, read by small modules in `src/config/` (e.g. `time.js` for `TIME_ZONE`, which stops the server at start when the value is invalid).

## Goals / Non-Goals

**Goals**
- A browser that requests a CMS file path from the Fortlet origin gets the file from the file host.
- No project-specific code in the server: prefixes and hosts are configuration.
- Easy to remove later: one capability, one setting, one router.

**Non-Goals**
- Fetching or caching files in the server (reverse proxy).
- Rewriting addresses in published data or in rendered pages.
- Any part of managed assets (change `deliver-assets`).

## Decisions

### 1. Redirect, not reverse proxy
Decided by the user. A redirect keeps file bytes out of Node: no streaming, timeouts, range requests or caching headers to get right, and no new dependency. The cost is one extra round trip per file. A proxy would only be needed if the file host must not be reachable from the browser.

### 2. Setting format
`FILE_REDIRECTS` holds comma-separated pairs `prefix=base`, e.g. `/fileadmin/=https://cms.example.org,/uploads/=https://cms.example.org`. Whitespace around entries is ignored. One variable keeps the configuration in one place and matches the style of `LOCALES`.
Alternative: a section in the template set manifest. Rejected: the file host depends on the deployment (local, staging, production), not on the frontend.

### 3. Target address
Target = base without trailing `/` + the request path as received (still percent-encoded) + the query string, if any. The prefix is kept, since the file host serves the same paths. Encoded characters stay encoded, so nothing is decoded and encoded again.

### 4. Status 307
`307 Temporary Redirect`, with `Cache-Control: max-age=300`. Temporary, so a changed base address takes effect in browsers soon; a short cache saves the extra round trip on repeated views. `301`/`308` would stick in browsers, which a provisional mapping must avoid. `302` would also do for GET and HEAD; `307` states the method is kept.

### 5. Order and checks
The router is mounted after the set's static files and before the API. Prefixes that overlap `/api/` are refused at start, so the order relative to the API does not matter in practice; static files of the set win by order. At start the server refuses:
- a prefix that does not begin and end with `/`, or is `/` alone (it would swallow every page);
- a prefix that overlaps `/api/` or the public path of the starting set (one is a prefix of the other);
- a base address that is not an absolute `http:` or `https:` URL, or has a query or fragment.
For a set activated later the server cannot refuse to keep running; it logs a warning, and the set's files take precedence by order. Requests below the set's public path end there with 404 anyway, so a fully overlapping prefix simply has no effect.

### 6. Dot segments
A path with a `.` or `..` segment (also percent-encoded, `%2e`) under a prefix is answered with 404 and not redirected. Browsers remove dot segments before sending; a request that still has them is not a file request of a page.

### 7. Marked provisional
The README, the start log line (`File redirects (provisional): /fileadmin/ -> https://…`) and the spec's purpose say so. Retiring it later removes the capability, the setting and the router together.

## Risks / Trade-offs

- [The redirect exposes the file host's address] → It is already public when the browser loads files from the CMS; a project that must hide it needs a proxy, which is out of scope.
- [One extra round trip per file] → Short caching of the redirect; acceptable for the proof of concept.
- [A prefix shadows a page path, e.g. a page with slug `fileadmin`] → Documented: prefixes take precedence over pages. Projects choose prefixes that are file paths of their CMS.

## Migration Plan

Opt-in: deployments without `FILE_REDIRECTS` are not affected. Rollback: remove the variable.
