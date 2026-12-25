# Proposal

## Why

Delivered pages carry no security headers, and every response names the framework (`X-Powered-By: Express`). Content and rich text are rendered as trusted HTML, so a compromised content source or a leaked key can place markup in pages; headers that browsers enforce limit what such markup can do, and they stop other sites from framing the pages. Only uploaded SVG files have protective headers today.

## What Changes

- `X-Powered-By` is no longer sent.
- Every response carries `X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin-when-cross-origin`.
- Every response carries `X-Frame-Options`, by default `SAMEORIGIN`; `FRAME_OPTIONS` sets `SAMEORIGIN`, `DENY` or `off`. **BREAKING** for installations whose pages are framed by another origin, such as a CMS preview on another host: they set `FRAME_OPTIONS=off` (a list of allowed origins comes with the content security policy, #675).
- `HSTS_MAX_AGE` (seconds; off by default) adds `Strict-Transport-Security: max-age=<seconds>` for installations whose proxy does not set it.
- `SECURITY_HEADERS=off` leaves all of these headers to a reverse proxy (`X-Powered-By` stays off).
- Headers that a route sets itself, such as those of uploaded files, are kept.

## Capabilities

### New Capabilities

- `security-headers`: the headers the server sends to limit what browsers do with its responses, and their settings.

### Modified Capabilities

None.

## Impact

- `src/server.js` (disable `x-powered-by`, mount a small header middleware first), settings in `src/config/` validated at start.
- Unit tests for settings and middleware; functional tests for a page, an API response and an uploaded SVG.
- `documentation/operators/settings.md`, `running.md`, the checklist in `index.md`, and a note for CMS previews in the publisher documentation.
- No new dependency (no `helmet`; five headers do not need it).
