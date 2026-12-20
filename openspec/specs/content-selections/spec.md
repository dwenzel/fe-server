# content-selections Specification

## Purpose

A selection picks content by what it is, not by where it was placed: independent items, or pages. It serves lists whose entries are published on their own, such as news, and applications that load such entries as data.

## Requirements

### Requirement: Selections in content
The system SHALL let a type definition declare that a property of its data holds a selection. A selection SHALL state whether it picks items or pages and the type to pick from, and MAY state filters on properties of their data, an ordering by one or more properties, a limit and an offset. A filter SHALL compare a property with a value, with a set of values, or with a range.

#### Scenario: Latest entries of a category
- **GIVEN** a list type whose property `entries` is declared as a selection
- **WHEN** a client submits an item of that type selecting the type `news`, filtered by a category, ordered by date descending, limited to five
- **THEN** the system stores the item with the selection

#### Scenario: Selection of an undefined type
- **WHEN** a client submits content whose selection names a type that has no definition for the kind it picks
- **THEN** the system responds with status 400 and names the type

#### Scenario: Malformed selection
- **WHEN** a client submits content whose selection has a filter without a property or an ordering with an unknown direction
- **THEN** the system responds with status 400 and lists the violations

### Requirement: What a selection picks
The system SHALL pick, for a selection, the independent items of the stated type and of all types derived from it that satisfy every filter, in the stated order, within limit and offset. Embedded items SHALL NOT be picked. Items equal under the ordering SHALL be returned in a stable order.

#### Scenario: Derived types
- **GIVEN** independent items of the types `news-press` and `news-event`, both derived from `news`
- **WHEN** a selection of type `news` is resolved
- **THEN** items of both types are picked

#### Scenario: Embedded item of the same type
- **GIVEN** an item of type `news` embedded in a page
- **WHEN** a selection of type `news` is resolved
- **THEN** that item is not picked

#### Scenario: Nothing matches
- **WHEN** no item satisfies the filters of a selection
- **THEN** the selection resolves to an empty list

### Requirement: Selections of pages
The system SHALL pick, for a selection of pages, the stored pages of the stated page type and of all page types derived from it that satisfy every filter, wherever they are in the page tree. A selection of pages MAY be limited to the pages below a given page. Each picked page SHALL be delivered with its id, type, data, metadata and path, and without its slots.

#### Scenario: Articles as pages
- **GIVEN** pages of type `article` at different places in the page tree
- **WHEN** a selection of pages of type `article`, ordered by a date property descending and limited to three, is resolved
- **THEN** the three most recent article pages are picked, each with its path

#### Scenario: Limited to a branch
- **GIVEN** article pages below two different sections
- **WHEN** a selection of pages of type `article` is limited to the pages below one section
- **THEN** only pages below that section are picked

#### Scenario: Page containing the selection
- **WHEN** a page holds a selection that the page itself satisfies
- **THEN** the page is picked like any other, without its slots

### Requirement: Selections are resolved at delivery
The system SHALL resolve a selection each time the content holding it is delivered.

#### Scenario: New entry
- **GIVEN** a page with a list that selects the latest five items of type `news`
- **WHEN** a client creates a newer independent item of that type
- **THEN** the page delivers the new item in the list without having been written again

#### Scenario: Removed entry
- **GIVEN** an item picked by a selection
- **WHEN** a client deletes the item
- **THEN** content delivered afterwards no longer contains it

#### Scenario: One entry in several lists
- **GIVEN** two lists on different pages whose selections both match an item
- **WHEN** the pages are delivered
- **THEN** both contain the item

### Requirement: Public query of independent items
The system SHALL let clients read the independent items of an item type, and the pages of a page type, as JSON with the filters, ordering, limit and offset of a selection, and SHALL state the total number of matches in the response.

#### Scenario: Application loads a filtered list
- **WHEN** a client queries the items of type `news` filtered by a category with a limit of ten
- **THEN** the system responds with at most ten matching items in the requested order and the total number of matches

#### Scenario: Pages of a type
- **WHEN** a client queries the pages of type `article` with a limit of ten
- **THEN** the system responds with at most ten matching pages, each with its path, and the total number of matches

#### Scenario: Undefined type
- **WHEN** a client queries a type that has no definition
- **THEN** the system responds with status 404
