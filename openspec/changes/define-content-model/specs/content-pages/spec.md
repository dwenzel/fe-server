# Spec Delta

## ADDED Requirements

### Requirement: Page type and data
The system SHALL accept an optional `type` on a page and SHALL treat a page without one as type `default`. The page's `data` SHALL be validated against the schema of the page type.

#### Scenario: Typed page
- **WHEN** a client submits a page with a defined page type and data valid for it
- **THEN** the system stores the page

#### Scenario: Undefined page type
- **WHEN** a client submits a page whose type has no page type definition
- **THEN** the system responds with status 400

#### Scenario: Page without a type
- **WHEN** a client submits a page without a `type`
- **THEN** the system validates its data against the page type `default`

### Requirement: Page slots
The system SHALL accept `slots` on a page as defined for items in the `content-items` capability, with the slot names its page type defines. A page without slots has no items.

#### Scenario: Page with content
- **WHEN** a client submits a page with three embedded items in its slot `main`
- **THEN** the system stores the page and the three items

#### Scenario: Invalid embedded item
- **WHEN** a client submits a page with an embedded item whose data violates its type's schema
- **THEN** the system responds with status 400 and stores neither the page nor any of its items

### Requirement: Page locale
The system SHALL accept an optional `locale` on a page, given as a language tag. A page without a locale SHALL inherit the locale of its nearest ancestor that has one.

#### Scenario: Language branch
- **GIVEN** a page with slug `en` and locale `en-US` below the root
- **WHEN** a page without a locale is stored below it
- **THEN** the effective locale of that page is `en-US`

#### Scenario: Malformed locale
- **WHEN** a client submits a page whose locale is not a language tag
- **THEN** the system responds with status 400

### Requirement: Page assets
The system SHALL accept an optional list of `assets` on a page. Each entry SHALL state whether it is a style or a script and where it is loaded from. The list is in addition to the assets every page of the frontend loads.

#### Scenario: Page with an application bundle
- **WHEN** a client submits a page whose assets name one script
- **THEN** the system stores the entry with the page

#### Scenario: Unknown asset kind
- **WHEN** a client submits an asset entry that is neither a style nor a script
- **THEN** the system responds with status 400

## MODIFIED Requirements

### Requirement: Page deletion
The system SHALL delete a stored page on request together with all items embedded in it, at any depth, and SHALL refuse to delete any page while it has child pages. Independent items the page referred to stay stored.

#### Scenario: Deleting a page
- **WHEN** a client deletes an existing page that has no child pages
- **THEN** the system responds with status 204
- **AND** no item embedded in that page remains stored
- **AND** independent items it referred to remain stored

#### Scenario: Root page with children
- **WHEN** a client deletes the root page while child pages exist
- **THEN** the system responds with status 400

#### Scenario: Other page with child pages
- **WHEN** a client deletes a page that is not the root while it has child pages
- **THEN** the system responds with status 400

#### Scenario: Unknown page
- **WHEN** a client deletes a page that does not exist
- **THEN** the system responds with status 404
