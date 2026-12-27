# cache-status Specification

## Purpose

The cache status lets operators read through the backend API how much the in-memory caches hold, the page cache and the kept answers of endpoints, next to the memory the server process uses, so that container memory can be sized and a full cache recognised without estimating by hand.

## Requirements

### Requirement: Cache figures through the backend API
The system SHALL answer `GET /api/v1/backend/cache/status` with the API key, as other backend routes, with an object holding `page` and `endpoints`. For a cache that is on, each SHALL give `backend`, `entries`, `bytes` (the size counted against the limit: bodies, compressed copies and tags), `maxBytes` and `lifetime` in seconds. A cache that is off SHALL be given as `null`.

#### Scenario: Both caches on
- **GIVEN** the page cache is on and one endpoint is configured
- **WHEN** a client with the API key requests `GET /api/v1/backend/cache/status`
- **THEN** the answer is 200 and `page` and `endpoints` each give `backend` `memory`, `entries`, `bytes`, `maxBytes` and `lifetime`

#### Scenario: Page cache off, no endpoints
- **GIVEN** `PAGE_CACHE=off` and no `ENDPOINTS`
- **WHEN** a client with the API key requests the route
- **THEN** `page` and `endpoints` are `null`

#### Scenario: Without the API key
- **WHEN** a client requests the route without the API key
- **THEN** the answer is 401, as for other backend routes

### Requirement: Figures follow the cache contents
The figures SHALL describe the cache at the time of the request: storing a rendered page or a kept answer SHALL raise `entries` and `bytes`, and a write that clears pages SHALL lower them. The page cache SHALL also give `writes`, the number of content writes since the start, and `lastWrite`, the cause of the last write and the number of entries it removed, or `null` before the first.

#### Scenario: After a page is rendered
- **GIVEN** an empty page cache
- **WHEN** a visitor requests a published page and then the status is requested
- **THEN** `page.entries` is 1 and `page.bytes` is greater than 0

#### Scenario: After a write clears the page
- **GIVEN** the page is cached
- **WHEN** the page is published again and then the status is requested
- **THEN** `page.entries` is 0, `page.writes` has grown by one and `page.lastWrite` names what was removed

### Requirement: Process memory next to the cache figures
The answer SHALL carry `memory` with the process's `rss`, `heapTotal`, `heapUsed` and `external` in bytes, so the counted cache bytes can be compared with the memory in use.

#### Scenario: Memory figures
- **WHEN** a client with the API key requests the route
- **THEN** `memory` gives `rss`, `heapTotal`, `heapUsed` and `external` as whole numbers of bytes
