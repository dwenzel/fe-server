# page-delivery Specification

## Purpose

Delivery is the public side of the server: visitors and applications request pages and items and receive HTML or JSON. This spec describes the behaviour of the prototype as built.

## Requirements

### Requirement: Path resolution through the page tree
The system SHALL resolve a request path to a page by starting at the root page and matching each path segment against the slug of a child page of the page matched so far. Below a page whose type the template set declares as a record page, the remaining segments SHALL be resolved as the address of a record, as the record-pages capability describes.

#### Scenario: Root path
- **GIVEN** a root page exists
- **WHEN** a client requests `/`
- **THEN** the system delivers the root page

#### Scenario: Nested path
- **GIVEN** a page with slug `about` below the root and a page with slug `team` below it
- **WHEN** a client requests `/about/team`
- **THEN** the system delivers the page with slug `team`

#### Scenario: Unmatched segment
- **WHEN** any segment of the path matches no child page, and no page above it is a record page
- **THEN** the system responds with status 404

#### Scenario: Below a record page
- **GIVEN** a page at `/careers/ad` whose type is declared as a record page with the segment `job`
- **WHEN** a client requests `/careers/ad/job/energy-consultant-48229445`
- **THEN** the remaining segments are resolved as the address of a record of that page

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
The system SHALL report a missing page or item, and a failure to render, in the negotiated format and with a status code that reflects the error.

#### Scenario: Missing page, HTML
- **WHEN** a page is not found and the negotiated format is HTML
- **THEN** the system responds with status 404 and a rendered error page

#### Scenario: Missing page, JSON
- **WHEN** a page is not found and the negotiated format is JSON
- **THEN** the system responds with status 404 and a JSON error object

#### Scenario: Rendering failure
- **WHEN** rendering a page or item fails
- **THEN** the system responds with status 500 and a rendered error page that does not disclose internal details

#### Scenario: Rendering failure of a list
- **WHEN** rendering the list of pages or items fails
- **THEN** the system responds with status 500 and a JSON error object

### Requirement: Page JSON includes the item tree
The system SHALL include the items of a page when it delivers the page as JSON: by slot, in the order of the slot, with the slots of each item included in the same way. A reference SHALL be delivered as the item it refers to, and a selection as the items it picks.

#### Scenario: Page with nested items
- **GIVEN** a page with an item in slot `main` that has two embedded items in slot `left`
- **WHEN** a client requests the page as JSON
- **THEN** the response contains the item under the page's slot `main`
- **AND** the two items under that item's slot `left`, in order

#### Scenario: Referenced item
- **GIVEN** a page whose slot `main` holds a reference to an independent item
- **WHEN** a client requests the page as JSON
- **THEN** the response contains the current content of that item at the place of the reference

#### Scenario: Selection in an item
- **GIVEN** a page with an item whose data holds a selection of the latest news
- **WHEN** a client requests the page as JSON
- **THEN** the response contains the selection in the item's data as stored
- **AND** the picked items next to the data, with the total number of matches

#### Scenario: Page without items
- **WHEN** a client requests a page without items as JSON
- **THEN** the response contains the page with no slot entries

### Requirement: Static files of the template set
The system SHALL serve the static files of the active template set under the public path its manifest declares. A page path SHALL NOT be resolved below that public path.

#### Scenario: Stylesheet
- **WHEN** a client requests a stylesheet below the public path of the active set
- **THEN** the system responds with the file and a matching content type

#### Scenario: Missing file
- **WHEN** a client requests a file below the public path that the set does not contain
- **THEN** the system responds with status 404 without consulting the page tree
