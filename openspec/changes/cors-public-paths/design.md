# Design

## Context

- `src/server.js` calls `app.use(cors())` before all routes, so every response gets `Access-Control-Allow-Origin: *` and every preflight is answered with all methods.
- Public routes only read (`GET`): pages (HTML and JSON), items, `/api/v1/query`, `/api/v1/types`, `/api/v1/search`, `/endpoints`, files, health and version. All writes are under `/api/v1/backend/`.
- The change `backend-network-restriction` may later put the backend API on its own port; this change does not depend on it.

## Goals / Non-Goals

**Goals:**
- Browsers on other origins can read public content as today, by default.
- No CORS for the backend API.
- Operators can name the origins.

**Non-Goals:**
- Credentials (cookies) in cross-origin requests; the server has none.
- Different origin lists per path.

## Decisions

### 1. One middleware in front, deciding per request
The middleware skips any path under `/api/v1/backend` (the API version comes from the configuration) and otherwise calls `cors` with `methods: ['GET', 'HEAD']`, `credentials: false` and the configured origin. Skipping by path in one place covers every backend route, wherever it is mounted. The `cors` package already handles preflight, `Vary: Origin` and origin lists.
*Alternative:* `cors()` on each public router. Rejected: public routes are mounted in many places, and a forgotten one would lose CORS silently.

### 2. Preflights for the backend
With the middleware skipped, an `OPTIONS` request to a backend path reaches the routers, which answer 404 or 405 without CORS headers. That is enough for a browser to refuse the request.

### 3. Setting
`CORS_ORIGINS` is parsed at start: `*` → any origin; `off` → the middleware is not installed; otherwise each entry must parse as a URL whose `origin` equals the entry (so no path, query or trailing slash). Entries are compared exactly with the request's `Origin`.

## Risks / Trade-offs

- [A frontend that reads from the backend API cross-origin breaks] → None is known; the changelog names it.
- [An operator lists origins and forgets one] → The page still works for that origin through normal navigation; only scripts from it are refused, which is what the list is for. The documentation shows the format.
