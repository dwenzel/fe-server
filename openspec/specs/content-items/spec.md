# content-items Specification

## Purpose

Items are pieces of content that belong to a page or to another item. A content source manages them through the backend API. This spec describes the behaviour of the prototype as built.

## Requirements

### Requirement: Item identity
The system SHALL require every item to carry a UUID `id` and a `type`. An item SHALL NOT be required to state a parent or a place.

#### Scenario: Missing id or type
- **WHEN** a client submits an item without `id` or without `type`
- **THEN** the system responds with status 400

#### Scenario: Malformed id
- **WHEN** a client submits an item whose `id` is not a UUID
- **THEN** the system responds with status 400

### Requirement: Item data
The system SHALL accept a `data` object on an item, validated against the schema of the item's type. Data may be nested to any depth the schema allows.

#### Scenario: Valid data
- **WHEN** a client submits an item whose data is valid for its type
- **THEN** the system stores the item with the data unchanged

#### Scenario: Item without data
- **WHEN** a client submits an item without `data`
- **THEN** the system validates an empty object against the schema of the type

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

### Requirement: Slots
The system SHALL accept `slots` on a page and on an item: for each slot name the type defines, an ordered list of entries. An entry SHALL be either an embedded item, given as a complete item document, or a reference to an independent item by id. The order of the list is the order in which the entries are delivered.

#### Scenario: Two columns
- **GIVEN** an item type with the slots `left` and `right`
- **WHEN** a client submits an item of that type with two embedded items in `left` and one in `right`
- **THEN** the system stores the item and delivers the entries of each slot in the submitted order

#### Scenario: Slot the type does not define
- **WHEN** a client submits a page or item with a slot name its type does not define
- **THEN** the system responds with status 400 and names the slots the type defines

#### Scenario: Reordering
- **WHEN** a client submits a parent again with the same entries in another order
- **THEN** the entries are delivered in the new order and no entry has been changed

### Requirement: Embedded items
The system SHALL treat an item given inside a slot as embedded in that parent: it is stored with the parent, replaced when the parent is written again, and removed when the parent is removed or written without it. An embedded item SHALL be readable by its id. It SHALL NOT be written or removed through the item endpoints, and it SHALL NOT be referenced from another slot.

#### Scenario: Parent written without an embedded item
- **GIVEN** a page with three embedded items
- **WHEN** the page is written again with two of them
- **THEN** the third item is no longer stored

#### Scenario: Nested embedding
- **GIVEN** a page with an embedded item that has two embedded items of its own
- **WHEN** the page is removed
- **THEN** none of the three items remains stored

#### Scenario: Direct write to an embedded item
- **WHEN** a client writes to or deletes the id of an embedded item through the item endpoints
- **THEN** the system responds with status 409 and names the parent that holds the item

### Requirement: Independent items
The system SHALL treat an item written through the item endpoints as independent: it is stored without a place, stays stored until it is removed explicitly, and can be referenced from any number of slots and picked by selections.

#### Scenario: Item without any page
- **WHEN** a client creates a valid item through the item endpoints
- **THEN** the system stores it although no page or item refers to it

#### Scenario: One item in two places
- **GIVEN** an independent item
- **WHEN** two pages are written, each with a reference to it in a slot
- **THEN** both pages deliver the item

#### Scenario: Independent item replaced
- **GIVEN** an independent item referenced from two pages
- **WHEN** a client replaces the item
- **THEN** both pages deliver the new content without having been written again

### Requirement: References must resolve
The system SHALL accept a reference in a slot only if it names a stored independent item. A rejection SHALL list every reference that does not resolve.

#### Scenario: Reference to an unknown item
- **WHEN** a client submits a page with a reference to an id that is not stored
- **THEN** the system responds with status 400 and names the id

#### Scenario: Reference to an embedded item
- **WHEN** a client submits a page with a reference to an item that is embedded elsewhere
- **THEN** the system responds with status 400

### Requirement: Removal of an independent item
The system SHALL remove every reference to an independent item when the item is removed.

#### Scenario: Removed item in a manually composed list
- **GIVEN** an independent item referenced from a slot of a page
- **WHEN** a client deletes the item
- **THEN** the system responds with status 204
- **AND** the page is delivered without that entry and with the remaining entries in order

### Requirement: No cycles
The system SHALL reject a write through which an item would contain itself, directly or through references.

#### Scenario: Item refers to itself
- **WHEN** a client replaces an independent item so that one of its slots, at any depth, refers to the item itself
- **THEN** the system responds with status 400

### Requirement: Volatile storage
The system SHALL keep items in memory only. Stored items are lost when the process stops.

#### Scenario: Restart
- **GIVEN** items have been stored
- **WHEN** the server process is restarted
- **THEN** no items are stored
