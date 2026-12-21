# file-redirects Specification

## Purpose

Provisional. Some file paths reach the browser without passing through the publisher, such as site-relative paths in data a JavaScript app loads from an endpoint of the CMS. The server redirects such paths to the file host, configured by prefix. This bridges the time until the server manages files itself; the capability is to be retired then.

## Requirements

### Requirement: Redirecting file paths to a file host
The system SHALL let an operator configure path prefixes, each with the base address of a file host. The system SHALL answer a GET or HEAD request whose path begins with a configured prefix with a temporary redirect to the base address followed by the request's path and query, unchanged. The system SHALL NOT fetch, check or store the file. This capability is provisional, until the server manages files itself.

#### Scenario: Image of a CMS endpoint
- **GIVEN** the prefix `/fileadmin/` with the base address `https://cms.example.org`
- **WHEN** a browser requests `/fileadmin/_processed_/a/b/photo.jpg?v=2` from the server
- **THEN** the server answers with a temporary redirect to `https://cms.example.org/fileadmin/_processed_/a/b/photo.jpg?v=2`

#### Scenario: Base address with a path
- **GIVEN** the prefix `/media/` with the base address `https://files.example.org/site`
- **WHEN** a browser requests `/media/doc.pdf`
- **THEN** the server redirects to `https://files.example.org/site/media/doc.pdf`

#### Scenario: Path outside the prefixes
- **GIVEN** the prefix `/fileadmin/`
- **WHEN** a browser requests `/about`
- **THEN** the server delivers the page as before

#### Scenario: Without configuration
- **WHEN** no prefix is configured
- **THEN** the server answers every request as before

### Requirement: Requests that are not redirected
The system SHALL NOT redirect requests with methods other than GET and HEAD. The system SHALL answer a request under a prefix whose path contains a `.` or `..` segment, also percent-encoded, with 404 and SHALL NOT redirect it.

#### Scenario: Other methods
- **GIVEN** the prefix `/fileadmin/`
- **WHEN** a client sends a POST request to `/fileadmin/upload`
- **THEN** the server does not redirect it

#### Scenario: Path with a dot segment
- **GIVEN** the prefix `/fileadmin/`
- **WHEN** a client requests `/fileadmin/../api/v1/pages`, with the dot segment kept as sent
- **THEN** the server answers with 404 and does not redirect

### Requirement: Checking file redirects at start
The system SHALL refuse to start, naming the entry, when a configured prefix does not begin and end with `/`, is `/` alone, or overlaps the path of the API or the public path of the template set it starts with, and when a base address is not an absolute `http` or `https` address.

#### Scenario: Prefix overlapping the API
- **WHEN** the server starts with the prefix `/api/`
- **THEN** it does not start and reports the prefix

#### Scenario: Base address that is not absolute
- **WHEN** the server starts with the base address `cms.example.org`
- **THEN** it does not start and reports the base address

### Requirement: Static files before redirects
The system SHALL serve the template set's static files and the API before it applies a redirect. When a template set activated after start has a public path that overlaps a prefix, the system SHALL log a warning.

#### Scenario: Static file of the set under a prefix
- **GIVEN** the prefix `/assets/legacy/`, and a set activated after start whose public path is `/assets` and which holds a file under `/assets/legacy/`
- **WHEN** a browser requests that file
- **THEN** the server delivers the set's file and has logged a warning about the overlap
