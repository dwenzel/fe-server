# content-pages Specification

## Purpose

Pages are the addressable units of content. A content source creates, replaces and deletes them through the backend API. This spec describes the behaviour of the prototype as built.

## Requirements

### Requirement: Page identity
The system SHALL identify every page by a UUID supplied by the client and SHALL reject a page without a valid UUID.

#### Scenario: Missing id
- **WHEN** a client creates a page without an `id`
- **THEN** the system responds with status 400

#### Scenario: Malformed id
- **WHEN** a client creates a page whose `id` is not a UUID
- **THEN** the system responds with status 400

### Requirement: Page hierarchy
The system SHALL organise pages as a tree with at most one root page. A root page SHALL have no parent and an empty or absent slug. A page marked as not being the root SHALL have a parent and a non-empty slug.

#### Scenario: Second root page
- **GIVEN** a root page exists
- **WHEN** a client creates another page with `isRoot` set to true and a different id
- **THEN** the system responds with status 400

#### Scenario: Root page with a parent or slug
- **WHEN** a client submits a page with `isRoot` set to true and a `parent` or a non-empty `slug`
- **THEN** the system responds with status 400

#### Scenario: Non-root page without parent or slug
- **WHEN** a client submits a page with `isRoot` set to false and no `parent` or no `slug`
- **THEN** the system responds with status 400

### Requirement: Slug format
The system SHALL accept a slug only if it consists of letters, digits, hyphens and underscores.

#### Scenario: Slug with other characters
- **WHEN** a client submits a page whose slug contains a slash, a dot or whitespace
- **THEN** the system responds with status 400

### Requirement: Page creation
The system SHALL store a valid page submitted to the backend API and SHALL confirm with status 201 and the page id. The stored page is the submitted document as a whole, including properties the system does not know.

#### Scenario: Valid page
- **WHEN** a client creates a valid page
- **THEN** the system responds with status 201 and the id of the page
- **AND** the page is returned by later read requests

#### Scenario: Existing id
- **GIVEN** a page with a given id exists
- **WHEN** a client creates a page with the same id
- **THEN** the system replaces the stored page and responds with status 201

### Requirement: Page replacement
The system SHALL replace a stored page as a whole when a client updates it, and SHALL require the id in the address to match the id in the body.

#### Scenario: Update of an existing page
- **WHEN** a client updates an existing page with a valid body
- **THEN** the system responds with status 200 and stores the new document in place of the old one

#### Scenario: Unknown page
- **WHEN** a client updates a page that does not exist
- **THEN** the system responds with status 404

#### Scenario: Id mismatch
- **WHEN** the id in the address differs from the id in the body
- **THEN** the system responds with status 400

### Requirement: Page deletion
The system SHALL delete a stored page on request and SHALL refuse to delete the root page while it has child pages. Deleting any other page does not affect its child pages or items.

#### Scenario: Deleting a page
- **WHEN** a client deletes an existing page that is not a root page with children
- **THEN** the system responds with status 204

#### Scenario: Root page with children
- **WHEN** a client deletes the root page while child pages exist
- **THEN** the system responds with status 400

#### Scenario: Unknown page
- **WHEN** a client deletes a page that does not exist
- **THEN** the system responds with status 404

### Requirement: Volatile storage
The system SHALL keep pages in memory only. Stored pages are lost when the process stops.

#### Scenario: Restart
- **GIVEN** pages have been stored
- **WHEN** the server process is restarted
- **THEN** no pages are stored
