# backend-api-access Specification

## Purpose

The backend API is the interface a content source uses to manage pages and items. This spec describes how access to it is controlled in the prototype as built.

## Requirements

### Requirement: API key authentication
The system SHALL accept requests to the backend API only if they carry the configured key in the `X-Api-Key` header. A single key is configured per server instance. The key SHALL be configured explicitly: outside the test environment, the system SHALL NOT start without one, SHALL NOT start with a key shorter than 32 characters, and SHALL NOT fall back to a built-in key.

#### Scenario: Missing key
- **WHEN** a request to a backend endpoint carries no `X-Api-Key` header
- **THEN** the system responds with status 401

#### Scenario: Wrong key
- **WHEN** a request to a backend endpoint carries a key that differs from the configured one
- **THEN** the system responds with status 401

#### Scenario: Valid key
- **WHEN** a request to a backend endpoint carries the configured key
- **THEN** the system processes the request

#### Scenario: No key configured
- **WHEN** the server is started outside the test environment without `API_KEY`
- **THEN** it does not start and names the missing setting

#### Scenario: Key too short
- **WHEN** the server is started outside the test environment with an `API_KEY` of 20 characters
- **THEN** it does not start, and its message names the setting, the minimum of 32 characters and the actual length, but not the key

#### Scenario: Short key in the test environment
- **WHEN** the server is started with `NODE_ENV=test` and the key `test-api-key`
- **THEN** it starts

### Requirement: Public endpoints need no key
The system SHALL serve the delivery endpoints, the health endpoint and the version endpoint without authentication.

#### Scenario: Health check
- **WHEN** a client requests the health endpoint without a key
- **THEN** the system responds with status 200 and a healthy status

#### Scenario: Version
- **WHEN** a client requests the version endpoint without a key
- **THEN** the system responds with status 200 and the API version

### Requirement: Backend read access
The system SHALL let an authenticated client read a single page or item by id and list all pages or items as JSON.

#### Scenario: Reading a stored page
- **WHEN** an authenticated client requests a stored page by id from the backend API
- **THEN** the system responds with status 200 and the stored document

#### Scenario: Unknown id
- **WHEN** an authenticated client requests an id that is not stored
- **THEN** the system responds with status 404

### Requirement: Key comparison in constant time
The system SHALL compare the key of a request with the configured key in a way whose duration does not depend on the content or the length of the key sent. This SHALL apply wherever the system checks the key.

#### Scenario: Wrong key with the right beginning
- **GIVEN** the configured key is 64 characters long
- **WHEN** a request carries a key whose first 63 characters match and whose last one differs
- **THEN** the system responds with status 401, after a comparison of the same work as for a key that differs in its first character

#### Scenario: Wrong key of another length
- **WHEN** a request carries a key shorter or longer than the configured one
- **THEN** the system responds with status 401, after a comparison of the same work as for a key of the right length

### Requirement: Limit on failed authentication
The system SHALL count requests to the backend API that are refused for a missing or wrong key, per client address. When an address reaches `AUTH_FAILURE_LIMIT` failures (default 10) within `AUTH_FAILURE_WINDOW` seconds (default 60), the system SHALL answer every backend request from that address with status 429 and a `Retry-After` header for the next `AUTH_FAILURE_WINDOW` seconds, without checking its key. `AUTH_FAILURE_LIMIT=0` SHALL turn the limit off.

#### Scenario: Too many wrong keys
- **GIVEN** the default settings
- **WHEN** a client sends 10 backend requests with wrong keys within a minute, and then an eleventh
- **THEN** the first 10 are answered with 401 and the eleventh with 429 and a `Retry-After` header

#### Scenario: Valid key while blocked
- **GIVEN** an address is blocked
- **WHEN** it sends a backend request with the configured key
- **THEN** the system answers 429 and does not process the request

#### Scenario: Block expires
- **GIVEN** an address was blocked
- **WHEN** `AUTH_FAILURE_WINDOW` seconds have passed and it sends a request with the configured key
- **THEN** the system processes the request

#### Scenario: Other clients are not affected
- **GIVEN** an address is blocked
- **WHEN** a client at another address sends a backend request with the configured key
- **THEN** the system processes the request

#### Scenario: Valid requests are not counted
- **WHEN** a client sends many backend requests with the configured key
- **THEN** none of them is answered with 429

#### Scenario: Public endpoints are not limited
- **GIVEN** an address is blocked
- **WHEN** it requests a delivered page or the health endpoint
- **THEN** the system answers as usual

#### Scenario: Limit turned off
- **GIVEN** `AUTH_FAILURE_LIMIT=0`
- **WHEN** a client sends any number of requests with wrong keys
- **THEN** each is answered with 401

#### Scenario: Blocking is logged
- **WHEN** an address is blocked
- **THEN** the system logs one warning that names the address and the block duration, and not the key sent

### Requirement: Client address behind a reverse proxy
The system SHALL take the client address from the connection by default. With `TRUST_PROXY` set, it SHALL take the address from `X-Forwarded-For` as far as the trusted proxies named by the setting reach. An invalid `TRUST_PROXY` SHALL prevent the start with a message that names the setting.

#### Scenario: No proxy trusted
- **GIVEN** `TRUST_PROXY` is not set
- **WHEN** a request carries `X-Forwarded-For: 203.0.113.7`
- **THEN** the system uses the address of the connection, not 203.0.113.7

#### Scenario: Behind a trusted proxy
- **GIVEN** `TRUST_PROXY=1` and a request that reaches the server through one proxy, which sends `X-Forwarded-For: 203.0.113.7`
- **WHEN** the request fails authentication
- **THEN** the failure is counted for 203.0.113.7

#### Scenario: Invalid setting
- **WHEN** the server is started with `TRUST_PROXY=sometimes`
- **THEN** it does not start and names `TRUST_PROXY`

### Requirement: Separate backend listener
With `BACKEND_PORT` set, the system SHALL listen for the backend API on that port, at `BACKEND_HOST` (default `HOST`), and SHALL answer requests to backend paths on the public port with status 404. The backend listener SHALL serve the backend API and the health endpoint only, and answer other paths with 404. Without `BACKEND_PORT`, the backend API SHALL be served on the public port as before.

#### Scenario: Backend on its own port
- **GIVEN** `PORT=8080` and `BACKEND_PORT=8081`
- **WHEN** a client with the configured key creates a page through port 8081
- **THEN** the system stores the page, and it is delivered on port 8080

#### Scenario: Backend path on the public port
- **GIVEN** `BACKEND_PORT=8081`
- **WHEN** a client with the configured key requests `/api/v1/backend/pages` on the public port
- **THEN** the system responds with 404 and processes nothing

#### Scenario: Delivery on the backend port
- **GIVEN** `BACKEND_PORT=8081`
- **WHEN** a client requests a delivered page on port 8081
- **THEN** the system responds with 404

#### Scenario: Health on both ports
- **GIVEN** `BACKEND_PORT=8081`
- **WHEN** a client requests the health endpoint on either port
- **THEN** the system responds with status 200

#### Scenario: Same port twice
- **WHEN** the server is started with `BACKEND_PORT` equal to `PORT` on the same host
- **THEN** it does not start and names `BACKEND_PORT`

#### Scenario: Stopping with two listeners
- **GIVEN** `BACKEND_PORT` is set
- **WHEN** the server receives SIGTERM
- **THEN** both listeners stop accepting connections, requests in flight on either finish, and the server exits with status 0 within 10 seconds

### Requirement: Backend address allowlist
With `BACKEND_ALLOWED_ADDRESSES` set to a comma-separated list of addresses and CIDR ranges, the system SHALL answer backend requests from client addresses outside the list with status 403, before checking the key. The client address SHALL be determined as for the limit on failed authentication. An invalid entry SHALL prevent the start with a message that names the setting and the entry.

#### Scenario: Allowed address
- **GIVEN** `BACKEND_ALLOWED_ADDRESSES=10.0.0.0/8`
- **WHEN** a client at 10.1.2.3 sends a backend request with the configured key
- **THEN** the system processes the request

#### Scenario: Other address
- **GIVEN** `BACKEND_ALLOWED_ADDRESSES=10.0.0.0/8`
- **WHEN** a client at 203.0.113.7 sends a backend request with the configured key
- **THEN** the system responds with 403 and processes nothing

#### Scenario: Public endpoints from any address
- **GIVEN** `BACKEND_ALLOWED_ADDRESSES=10.0.0.0/8`
- **WHEN** a client at 203.0.113.7 requests a delivered page or the health endpoint
- **THEN** the system answers as usual

#### Scenario: IPv6 and mapped IPv4
- **GIVEN** `BACKEND_ALLOWED_ADDRESSES=127.0.0.1,::1`
- **WHEN** a client connects from `::ffff:127.0.0.1`
- **THEN** the request is treated as coming from 127.0.0.1 and is allowed

#### Scenario: Invalid entry
- **WHEN** the server is started with `BACKEND_ALLOWED_ADDRESSES=10.0.0.0/33`
- **THEN** it does not start and names the setting and the entry
