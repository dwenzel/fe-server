# Spec Delta

## ADDED Requirements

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
