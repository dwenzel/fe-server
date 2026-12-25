# Design

## Context

- Express sends `X-Powered-By: Express`; `app.disable('x-powered-by')` is never called.
- `src/routers/filesRouter.js` sets `X-Content-Type-Options: nosniff` for uploaded files and a restrictive `Content-Security-Policy` for SVG files.
- Pages are rendered from content as trusted HTML. A CMS preview may show pages in an iframe on the CMS's host.
- The content security policy is board task #675; it will need its own design (inline scripts and styles of template sets) and can add `frame-ancestors` with a list of origins.

## Goals / Non-Goals

**Goals:**
- Safe defaults that do not change how pages render.
- One switch to leave the headers to a reverse proxy.

**Non-Goals:**
- A content security policy (#675), `Permissions-Policy`, cross-origin isolation headers.
- Headers per path or per template set.

## Decisions

### 1. A small middleware, mounted first
It sets the headers with `res.setHeader` before any route runs, so routes can still override them (the SVG policy keeps working, and a route's own `X-Content-Type-Options` stays). Set first rather than on `finish`, because headers cannot be added once sent.
*Alternative:* `helmet`. Rejected: a dependency with many defaults (including a CSP) for five headers; its CSP default would break template sets before #675 is designed.

### 2. `X-Frame-Options` rather than `frame-ancestors`
`X-Frame-Options` is understood by all browsers and needs no CSP. `ALLOW-FROM` is obsolete and not offered. Installations with a CMS preview on another host set `FRAME_OPTIONS=off` until #675 offers `frame-ancestors` with origins.

### 3. `Referrer-Policy: strict-origin-when-cross-origin`
The browsers' default today; sending it makes it explicit and stable. Links to other sites get the origin only.

### 4. HSTS off by default
The server speaks HTTP; TLS ends at a proxy, which usually sets HSTS. A wrong HSTS cannot be undone for its `max-age`, so it is opt-in. No `includeSubDomains` or `preload`: they concern the whole domain and belong to its owner.

## Risks / Trade-offs

- [A CMS preview on another host stops showing pages] → Breaking change in the changelog; `FRAME_OPTIONS=off`; the publisher documentation mentions it.
- [A proxy sets the same headers] → Duplicate headers with the same value are harmless; `SECURITY_HEADERS=off` avoids them.
