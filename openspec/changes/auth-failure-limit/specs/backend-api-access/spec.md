# Spec Delta

## ADDED Requirements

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
