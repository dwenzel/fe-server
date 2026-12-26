## Why

The security headers of 0.7.0 do not limit what a delivered page may load or run. A Content Security Policy does: it stops a script injected into a page, for example through a value written into the markup, from running or from loading code of another host. Which sources a page needs is known by the template set (its scripts, styles, embeds such as video players or charts), not by the operator, and inline scripts can only be allowed safely by the server, which sees the rendered page.

## What Changes

- A set MAY declare a policy in its manifest under `contentSecurityPolicy`: directives and their sources, such as `script-src`, `style-src`, `img-src`, `frame-src`, `connect-src`.
- For each HTML page it renders, the server adds the SHA-256 hash of every inline script of that page to `script-src`. The hashes are computed when the page is rendered and kept with the cached page, so pages from the page cache carry the same policy without work per request.
- A new setting `CONTENT_SECURITY_POLICY` chooses `off`, `report-only` (default) or `enforce`. In report-only mode the header is `Content-Security-Policy-Report-Only`, so browsers report violations without blocking. `CSP_REPORT_URI` adds a `report-uri` and a `report-to` target.
- Without a policy in the manifest, the server sends no policy for pages.
- Managed files (`/files/...`) are delivered with a fixed restrictive policy (`default-src 'none'; style-src 'unsafe-inline'; sandbox`) when the setting is not `off`, so an uploaded SVG or HTML file cannot run script in the site's origin.
- The example set declares a policy.

Nothing changes for sets without a policy apart from the file policy, which is sent in report-only mode by default.

## Capabilities

### New Capabilities

- `content-security-policy`: the policy of pages (from the set, with hashes of inline scripts), its modes and reporting, its behaviour with the page cache, and the policy of managed files.

### Modified Capabilities

- `template-deployment`: the manifest accepts `contentSecurityPolicy`, and validation reports invalid directives or sources.

## Impact

- `src/services/templates/template-set.js` (manifest check), a new module for building the policy and hashing inline scripts of rendered HTML.
- `src/routers/pagesRouter.js` and error answers (header for rendered pages), `src/services/cache/page-cache.js` (keeps the policy with the entry), `src/routers/filesRouter.js` (file policy).
- `src/config/` (settings), documentation of settings, security headers and the manifest, CHANGELOG.
- Rendering cost: one pass over the rendered HTML per rendered page to find inline scripts, none for cached pages.
