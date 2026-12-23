# backend-api-access Specification

## Purpose

The backend API is the interface a content source uses to manage pages and items. This spec describes how access to it is controlled in the prototype as built.

## Requirements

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
