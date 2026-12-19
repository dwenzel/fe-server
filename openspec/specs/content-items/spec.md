# content-items Specification

## Purpose

Items are pieces of content that belong to a page or to another item. A content source manages them through the backend API. This spec describes the behaviour of the prototype as built.

## Requirements

### Requirement: Item identity and parent
The system SHALL require every item to carry a UUID `id`, a UUID `parent` and a `type`.

#### Scenario: Missing required property
- **WHEN** a client submits an item without `id`, `parent` or `type`
- **THEN** the system responds with status 400

#### Scenario: Malformed id or parent
- **WHEN** a client submits an item whose `id` or `parent` is not a UUID
- **THEN** the system responds with status 400

### Requirement: Fixed item types
The system SHALL accept only the item types `dynamic`, `list`, `news`, `project` and `event`.

#### Scenario: Unknown type
- **WHEN** a client submits an item with any other type
- **THEN** the system responds with status 400

### Requirement: Status attribute
The system SHALL accept the attribute `status` only with the values `Option1` or `Option2`.

#### Scenario: Other status value
- **WHEN** a client submits an item whose `attributes.status` has another value
- **THEN** the system responds with status 400

### Requirement: Parent must exist on creation
The system SHALL accept a new item only if its parent is a stored page or a stored item. The check applies to creation only.

#### Scenario: Unknown parent
- **WHEN** a client creates an item whose parent is neither a stored page nor a stored item
- **THEN** the system responds with status 400

#### Scenario: Parent removed later
- **GIVEN** an item exists
- **WHEN** its parent is deleted
- **THEN** the item remains stored

### Requirement: Item creation, replacement and deletion
The system SHALL store, replace as a whole, and delete items through the backend API with the same status codes as for pages.

#### Scenario: Valid item
- **WHEN** a client creates a valid item
- **THEN** the system responds with status 201 and the id of the item

#### Scenario: Update of an existing item
- **WHEN** a client updates an existing item and the id in the address matches the body
- **THEN** the system responds with status 200

#### Scenario: Unknown item
- **WHEN** a client updates or deletes an item that does not exist
- **THEN** the system responds with status 404

#### Scenario: Deleting an item
- **WHEN** a client deletes an existing item
- **THEN** the system responds with status 204

### Requirement: Items are stored apart from pages
The system SHALL keep items submitted through the item endpoints separate from the `items` array a page document may carry. It does not relate the two.

#### Scenario: Page with embedded items
- **WHEN** a client stores a page whose document contains an `items` array
- **THEN** those items are part of the page document only and are not returned by the item endpoints

### Requirement: Volatile storage
The system SHALL keep items in memory only. Stored items are lost when the process stops.

#### Scenario: Restart
- **GIVEN** items have been stored
- **WHEN** the server process is restarted
- **THEN** no items are stored
