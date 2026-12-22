# content-selections Specification

## Purpose

A selection picks content by what it is, not by where it was placed: independent items, or pages. It serves lists whose entries are published on their own, such as news, and applications that load such entries as data.

## Requirements

### Requirement: Selections in content
The system SHALL let a type definition declare that a property of its data holds a selection. A selection SHALL state whether it picks items or pages and the type or the list of types to pick from, and MAY state filters on properties of their data, an ordering by one or more properties, a limit and an offset. A filter SHALL compare a property with a value, with a set of values, or with a range.

#### Scenario: Latest entries of a category
- **GIVEN** a list type whose property `entries` is declared as a selection
- **WHEN** a client submits an item of that type selecting the type `news`, filtered by a category, ordered by date descending, limited to five
- **THEN** the system stores the item with the selection

#### Scenario: Several types
- **WHEN** a client submits an item whose selection picks pages of the types `article` and `event`
- **THEN** the system stores the item with the selection

#### Scenario: Selection of an undefined type
- **WHEN** a client submits content whose selection names a type that has no definition for the kind it picks, alone or in a list
- **THEN** the system responds with status 400 and names the type

#### Scenario: Malformed selection
- **WHEN** a client submits content whose selection has a filter without a property, an ordering with an unknown direction, or an empty list of types
- **THEN** the system responds with status 400 and lists the violations

### Requirement: What a selection picks
The system SHALL pick, for a selection, the independent items of each stated type and of all types derived from them that satisfy every filter, in the stated order, within limit and offset. Embedded items SHALL NOT be picked. Items equal under the ordering SHALL be returned in a stable order.

#### Scenario: Derived types
- **GIVEN** independent items of the types `news-press` and `news-event`, both derived from `news`
- **WHEN** a selection of type `news` is resolved
- **THEN** items of both types are picked

#### Scenario: List of types
- **GIVEN** independent items of the types `news`, `event` and `job`
- **WHEN** a selection of the types `news` and `event` is resolved
- **THEN** items of `news` and `event` are picked, in one ordering, and no item of `job`

#### Scenario: Embedded item of the same type
- **GIVEN** an item of type `news` embedded in a page
- **WHEN** a selection of type `news` is resolved
- **THEN** that item is not picked

#### Scenario: Nothing matches
- **WHEN** no item satisfies the filters of a selection
- **THEN** the selection resolves to an empty list

### Requirement: Selections of pages
The system SHALL pick, for a selection of pages, the stored pages of each stated page type and of all page types derived from them that satisfy every filter, wherever they are in the page tree. A selection of pages MAY be limited to the pages below a given page. Each picked page SHALL be delivered with its id, type, data, metadata and path, and without its slots.

#### Scenario: Articles as pages
- **GIVEN** pages of type `article` at different places in the page tree
- **WHEN** a selection of pages of type `article`, ordered by a date property descending and limited to three, is resolved
- **THEN** the three most recent article pages are picked, each with its path

#### Scenario: Limited to a branch
- **GIVEN** article pages below two different sections
- **WHEN** a selection of pages of type `article` is limited to the pages below one section
- **THEN** only pages below that section are picked

#### Scenario: Page containing the selection
- **GIVEN** an article page holding a list that selects the three most recent pages of type `article`
- **WHEN** the article page is delivered
- **THEN** the list holds the three most recent article pages other than the page itself, and the total does not count it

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
The system SHALL let clients read the independent items of an item type, and the pages of a page type, as JSON with the filters, ordering, limit and offset of a selection, and SHALL state the total number of matches in the response. A query SHALL accept several types. A query of pages SHALL accept a locale and then return only pages with that effective locale.

#### Scenario: Application loads a filtered list
- **WHEN** a client queries the items of type `news` filtered by a category with a limit of ten
- **THEN** the system responds with at most ten matching items in the requested order and the total number of matches

#### Scenario: Pages of a type
- **WHEN** a client queries the pages of type `article` with a limit of ten
- **THEN** the system responds with at most ten matching pages, each with its path, and the total number of matches

#### Scenario: Pages of several types in one language
- **WHEN** a client queries the pages of the types `article` and `event` with the locale `en-US`
- **THEN** the system responds with the matching pages of both types whose effective locale is `en-US`

#### Scenario: Malformed locale
- **WHEN** a client queries pages with a locale that is not a language with an optional script and region
- **THEN** the system responds with status 400

#### Scenario: Undefined type
- **WHEN** a client queries a type that has no definition, alone or in a list
- **THEN** the system responds with status 404

### Requirement: Page selections delivered in a page
When a selection of pages is delivered as part of a page, the system SHALL NOT pick that page, and, when that page has an effective locale, SHALL pick only pages with the same effective locale. Both rules SHALL apply before the total, the limit and the offset are computed.

#### Scenario: Selection in an item of the page
- **GIVEN** a page whose slot holds a list item that selects pages of the page's own type
- **WHEN** the page is delivered
- **THEN** the page itself is not picked

#### Scenario: Pages of the same language
- **GIVEN** article pages below a branch with locale `de-DE` and below a branch with locale `en-US`
- **WHEN** a page below the `de-DE` branch holding a selection of article pages is delivered
- **THEN** only article pages whose effective locale is `de-DE` are picked

#### Scenario: Holding page without locale
- **GIVEN** a site whose pages have no locale
- **WHEN** a page holding a selection of pages is delivered
- **THEN** pages are picked regardless of locale

#### Scenario: Item delivered on its own
- **WHEN** an independent item holding a selection of pages is delivered by its id, outside a page
- **THEN** pages are picked without excluding a page and without regard to locale

### Requirement: Page selections follow changes of the page tree
A selection of pages by effective locale SHALL use the effective locale each page has at the time the selection is resolved, after every earlier write. This SHALL hold when a page is moved to another parent and when the locale of an ancestor is set, changed or removed.

#### Scenario: Page moved to another language branch
- **GIVEN** an article page below the branch with locale `de-DE`
- **WHEN** a client stores the page again with a parent below the branch with locale `en-US`, and pages of type `article` are then queried with the locale `en-US`
- **THEN** the page is picked, and a query with the locale `de-DE` no longer picks it

#### Scenario: Locale of a branch changed
- **GIVEN** a branch page with locale `de-DE` and article pages below it without a locale of their own
- **WHEN** a client stores the branch page again with locale `de-AT`
- **THEN** a query with the locale `de-AT` picks the article pages, and a query with the locale `de-DE` does not

#### Scenario: Locale of a branch removed
- **GIVEN** an article page whose effective locale `en-US` comes from its parent
- **WHEN** a client stores the parent again without a locale, in a site whose root has none
- **THEN** a query with the locale `en-US` no longer picks the article page
