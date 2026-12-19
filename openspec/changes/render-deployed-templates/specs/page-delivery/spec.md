# Spec Delta

## ADDED Requirements

### Requirement: Static files of the template set
The system SHALL serve the static files of the active template set under the public path its manifest declares. A page path SHALL NOT be resolved below that public path.

#### Scenario: Stylesheet
- **WHEN** a client requests a stylesheet below the public path of the active set
- **THEN** the system responds with the file and a matching content type

#### Scenario: Missing file
- **WHEN** a client requests a file below the public path that the set does not contain
- **THEN** the system responds with status 404 without consulting the page tree

## MODIFIED Requirements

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
