## MODIFIED Requirements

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
