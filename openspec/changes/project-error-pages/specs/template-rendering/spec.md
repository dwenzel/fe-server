# Spec Delta

## MODIFIED Requirements

### Requirement: Error pages
The system SHALL render an error page with the status code and message, and SHALL fall back to a minimal HTML fragment if the error template cannot be rendered. The built-in error page SHALL be a complete, neutral HTML document showing only the status and a short message. It SHALL NOT carry the name of the server, links to the API or a stack trace.

#### Scenario: Error template unavailable
- **WHEN** the error template fails to render
- **THEN** the system responds with a minimal HTML fragment containing the status code and message

#### Scenario: Built-in error page
- **GIVEN** neither the source nor the active set provides an error page
- **WHEN** a visitor requests a path that matches no page
- **THEN** the answer is an HTML document with the status 404 and a short message
- **AND** it contains no link to `/api/v1`, no server name as heading and no stack trace

## ADDED Requirements

### Requirement: Error templates in the shell
A set's error template SHALL be rendered within the set's document shell. It SHALL receive the status, the shared data and menus for the locale and section of the error answer, and the styles and scripts of the set. It SHALL NOT receive page data or an error message from the server.

#### Scenario: Error template of a set
- **GIVEN** a set whose manifest declares the error template `@not-found` for 404 and the shared data `lang`
- **WHEN** a visitor requests a path that matches no page below an English page
- **THEN** the answer is the shell with the markup of `@not-found`, the English `lang` document and the menus of that page's section
- **AND** the template receives the status 404

#### Scenario: Default error template of a set
- **GIVEN** a set that declares only a `default` error template
- **WHEN** rendering a page fails
- **THEN** the answer has status 500 and shows the `default` error template with the status 500

### Requirement: Named error pages render as their page
A page that the source names as an error page SHALL be rendered as it is at its own address: with its page type's template, its own locale, its shared data and its menus. Only the status of the answer SHALL differ.

#### Scenario: Error page with menus
- **GIVEN** a page named as the error page for 404, rendered at its own address with a breadcrumb menu
- **WHEN** a visitor requests a path that matches no page
- **THEN** the answer shows the same markup as the page at its own address, with status 404
