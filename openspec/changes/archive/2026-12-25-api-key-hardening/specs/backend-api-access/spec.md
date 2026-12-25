# Spec Delta

## MODIFIED Requirements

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

## ADDED Requirements

### Requirement: Key comparison in constant time
The system SHALL compare the key of a request with the configured key in a way whose duration does not depend on the content or the length of the key sent. This SHALL apply wherever the system checks the key.

#### Scenario: Wrong key with the right beginning
- **GIVEN** the configured key is 64 characters long
- **WHEN** a request carries a key whose first 63 characters match and whose last one differs
- **THEN** the system responds with status 401, after a comparison of the same work as for a key that differs in its first character

#### Scenario: Wrong key of another length
- **WHEN** a request carries a key shorter or longer than the configured one
- **THEN** the system responds with status 401, after a comparison of the same work as for a key of the right length
