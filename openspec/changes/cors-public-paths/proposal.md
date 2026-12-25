# Proposal

## Why

Every response of the server allows requests from any origin (`Access-Control-Allow-Origin: *`), the backend API included. The backend API is authenticated by a header, so this is not a cross-site request forgery hole, but no browser needs to reach it, and allowing it widens what a script on another site can try. The public reads, on the other hand, are meant to be used by frontend code on other origins, and some installations want to name those origins.

## What Changes

- Cross-origin requests are allowed only for the public read requests: `GET` and `HEAD` of everything outside `/api/v1/backend/`, and their preflight. Responses of the backend API carry no CORS headers, and a preflight for it is not answered with them, so browsers refuse such requests.
- New setting `CORS_ORIGINS`: `*` (default, as today for public reads), a comma-separated list of origins (such as `https://www.example.org`), or `off`. With a list, a request from a listed origin gets that origin back in `Access-Control-Allow-Origin` with `Vary: Origin`; other origins get no CORS headers. With `off`, no response carries CORS headers.
- **BREAKING** only for clients that call the backend API from a browser on another origin; no known source does.

## Capabilities

### New Capabilities

- `cross-origin-access`: which requests other origins may make from a browser, and how the allowed origins are configured.

### Modified Capabilities

None.

## Impact

- `src/server.js`: the global `cors()` replaced by a middleware that applies CORS to public reads only; settings in `src/config/` with validation at start.
- Unit tests for the settings and the middleware; functional tests for a public read, a backend request and their preflights.
- `documentation/operators/settings.md`, `running.md` (access), the checklist in `index.md`.
- The `cors` package stays; it is configured per request.
