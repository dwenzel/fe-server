# Spec Delta

## MODIFIED Requirements

### Requirement: API key authentication
The system SHALL accept requests to the backend API only if they carry the configured key in the `X-Api-Key` header. A single key is configured per server instance. The key SHALL be configured explicitly: outside the test environment, the system SHALL NOT start without one and SHALL NOT fall back to a built-in key.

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
