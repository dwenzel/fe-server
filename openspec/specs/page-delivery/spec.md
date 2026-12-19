# page-delivery Specification

## Purpose

Delivery is the public side of the server: visitors and applications request pages and items and receive HTML or JSON. This spec describes the behaviour of the prototype as built.

## Requirements

### Requirement: Path resolution through the page tree
The system SHALL resolve a request path to a page by starting at the root page and matching each path segment against the slug of a child page of the page matched so far.

#### Scenario: Root path
- **GIVEN** a root page exists
- **WHEN** a client requests `/`
- **THEN** the system delivers the root page

#### Scenario: Nested path
- **GIVEN** a page with slug `about` below the root and a page with slug `team` below it
- **WHEN** a client requests `/about/team`
- **THEN** the system delivers the page with slug `team`

#### Scenario: Unmatched segment
- **WHEN** any segment of the path matches no child page
- **THEN** the system responds with status 404

#### Scenario: No root page
- **GIVEN** no root page exists
- **WHEN** a client requests any page path
- **THEN** the system responds with status 404

### Requirement: Access by id
The system SHALL deliver a single page or item by id and a list of all pages or items through public endpoints.

#### Scenario: Stored page by id
- **WHEN** a client requests a stored page by id from the public API
- **THEN** the system delivers that page

#### Scenario: Unknown id
- **WHEN** a client requests an id that is not stored
- **THEN** the system responds with status 404

### Requirement: Response format negotiation
The system SHALL deliver JSON when the `Accept` header is exactly `application/json`. Otherwise it SHALL use the `format` query parameter if present, then the preferred type of the `Accept` header, and JSON as the last resort.

#### Scenario: JSON requested by header
- **WHEN** a client requests a page with `Accept: application/json`
- **THEN** the system responds with the stored page document as JSON

#### Scenario: Browser request
- **WHEN** a client requests a page with an `Accept` header that prefers HTML
- **THEN** the system responds with a rendered HTML document

#### Scenario: Format parameter
- **WHEN** a client requests a page with `format=json` and an `Accept` header that prefers HTML
- **THEN** the system responds with JSON

### Requirement: Errors follow the response format
The system SHALL report a missing page or item in the negotiated format.

#### Scenario: Missing page, HTML
- **WHEN** a page is not found and the negotiated format is HTML
- **THEN** the system responds with status 404 and a rendered error page

#### Scenario: Missing page, JSON
- **WHEN** a page is not found and the negotiated format is JSON
- **THEN** the system responds with status 404 and a JSON error object

#### Scenario: Rendering failure
- **WHEN** rendering a page or item fails
- **THEN** the system responds with status 200 and the rendered error template

#### Scenario: Rendering failure of a list
- **WHEN** rendering the list of pages or items fails
- **THEN** the system responds with status 500 and a JSON error object
