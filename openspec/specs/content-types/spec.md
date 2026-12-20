# content-types Specification

## Purpose

Type definitions are the contract between content sources and the frontend. Each page type and item type is described once, in machine-readable form, and the server checks published content against it.

## Requirements

### Requirement: Type definitions
The system SHALL hold a set of type definitions. Each definition SHALL state a name, whether it describes pages or items, a JSON Schema for the `data` of content of that type, the names of the slots that can hold child items, and a delivery mode.

#### Scenario: Complete definition
- **WHEN** a definition with name, kind, schema, slots and delivery mode is loaded
- **THEN** content of that type is accepted and validated against the schema

#### Scenario: Incomplete or invalid definition
- **WHEN** a definition lacks a name or kind, or its schema is not a valid JSON Schema
- **THEN** the system rejects the whole set of definitions and reports which definition failed and why

#### Scenario: Duplicate name
- **WHEN** two definitions of the same kind share a name
- **THEN** the system rejects the whole set of definitions

### Requirement: Derived types
The system SHALL let a type definition name a base type of the same kind. Content of a derived type SHALL be valid against the schema of the base type and against the schema of the derived type. A derived type SHALL inherit the slots, the delivery mode and the template of its base unless it states its own. The list of type definitions SHALL state the base of each derived type.

#### Scenario: Two kinds of news
- **GIVEN** an item type `news` and item types `news-press` and `news-event` derived from it
- **WHEN** a client submits an item of type `news-press` whose data satisfies both the `news` schema and the `news-press` schema
- **THEN** the system stores the item

#### Scenario: Data violates the base schema
- **WHEN** a client submits an item of a derived type whose data lacks a property the base schema requires
- **THEN** the system responds with status 400 and lists the violation

#### Scenario: Inherited template
- **GIVEN** a derived type that states no template
- **WHEN** an item of that type is delivered
- **THEN** it is delivered in the way the base type defines

#### Scenario: Unknown base or cycle
- **WHEN** a definition names a base that does not exist, is of the other kind, or leads back to the definition itself
- **THEN** the system rejects the whole set of definitions and names the definition

### Requirement: Delivery mode
The system SHALL support two delivery modes for item types: `template`, where the item is rendered as part of its page, and `data`, where the item's data is provided to an application as JSON. Page types SHALL use the mode `template`.

#### Scenario: Data item
- **GIVEN** an item whose type has the delivery mode `data`
- **WHEN** a client requests the item by id as JSON
- **THEN** the system responds with the item's data

#### Scenario: Data item asked for as HTML
- **GIVEN** an item whose type has the delivery mode `data`
- **WHEN** a client requests the item by id as HTML
- **THEN** the system responds with the item's data as JSON

### Requirement: Type definitions are not written by content sources
The system SHALL NOT offer content sources a way to create or change type definitions. Definitions are provided together with the frontend's templates.

#### Scenario: Source tries to change a definition
- **WHEN** a client sends a write request for a type definition to the backend API
- **THEN** the system responds with status 404 or 405

### Requirement: Type definitions are readable
The system SHALL let clients list all type definitions and read a single definition including its schema, so that a source can validate content before publishing and frontend tooling can compare templates against the contract.

#### Scenario: Listing
- **WHEN** a client requests the list of type definitions
- **THEN** the system responds with name, kind, slots and delivery mode of every definition

#### Scenario: Single definition
- **WHEN** a client requests a definition by kind and name
- **THEN** the system responds with the definition including its JSON Schema

#### Scenario: Unknown definition
- **WHEN** a client requests a definition that does not exist
- **THEN** the system responds with status 404

### Requirement: Content is validated against its type
The system SHALL accept a page or item only if its type is defined for its kind and its `data` is valid against that type's schema. A rejection SHALL list every violation with the location in the data and a message.

#### Scenario: Undefined type
- **WHEN** a client submits an item whose type has no definition
- **THEN** the system responds with status 400 and names the unknown type

#### Scenario: Data violates the schema
- **WHEN** a client submits an item whose data lacks a property the schema requires
- **THEN** the system responds with status 400
- **AND** the response lists the missing property with its location

#### Scenario: Nested data
- **WHEN** a client submits an item whose data contains nested objects and arrays that are valid against the schema
- **THEN** the system stores the data unchanged

### Requirement: No source-specific concepts
The system SHALL NOT require properties that exist only because of the internal structure of a particular content source. Names of types, slots and data properties are chosen by the frontend's type definitions.

#### Scenario: Source-internal identifiers
- **WHEN** a client submits content that carries only the properties this specification and the type's schema define
- **THEN** the system accepts it without any identifier, column or type code of the source system
