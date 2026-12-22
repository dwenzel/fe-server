# Proposal

## Why

Some content is a browser application that loads its data from an endpoint of another system, for example a job list from the CMS. Called directly, every visitor's request reaches that system: it must allow cross-origin requests, the page must carry its absolute address, and when it is slow or down the application shows nothing. If the server fetches such data itself, it can serve it from its own host, keep the answers for a while and serve the last good answer when the source fails.

## What Changes

- The server can forward GET requests for configured endpoints to their source and return the answer: `ENDPOINTS=jobs=https://cms.example.org/?type=100` serves `/endpoints/jobs`. The request's query string is added to the source address.
- Answers are kept for a configured time (`ENDPOINT_CACHE_LIFETIME`, default 300 seconds), separately for each query string.
- After that time, the kept answer is still served while one refresh runs in the background.
- If the source fails, the last good answer is served up to a limit (`ENDPOINT_STALE_LIMIT`, default 86400 seconds).
- Only JSON is forwarded. No cookies, credentials or other request headers are passed on, and the source's redirects are not followed. Answers above a size limit (`ENDPOINT_MAX_SIZE`, default 5 MB) and slow sources (`ENDPOINT_TIMEOUT`, default 10 seconds) are refused.
- Invalid settings stop the server at start, as for file redirects.
- Answers are kept in the exchangeable cache backend introduced by `page-cache`, in memory for now.

## Capabilities

### New Capabilities

- `endpoint-proxy`: forwarding configured JSON endpoints of other systems, with kept answers, refresh and fallback to the last good answer.

### Modified Capabilities

None.

## Impact

- New `src/config/endpoints.js` (settings), `src/services/endpoints/` (fetching, keeping, refreshing), `src/routers/endpointsRouter.js`; mounted in `src/server.js` after the static files and before the pages.
- Uses the cache backend interface and memory backend of `page-cache`; this change is implemented after it.
- README: settings table and a section on endpoints. The backend API is not affected.
- Tests: unit tests with a stub source (kept answers, refresh, fallback, timeouts, size, content type, headers not passed on); functional tests against a small source server started by the test.
- Sources: a mapping writes the local address (`/endpoints/jobs`) instead of the source's address.
