# content-selections Specification

## Purpose

A selection picks content by what it is, not by where it was placed: independent items, or pages. It serves lists whose entries are published on their own, such as news, and applications that load such entries as data.

## Requirements

### Requirement: Selections in content
The system SHALL let a type definition declare that a property of its data holds a selection. A selection SHALL state whether it picks items or pages, and SHALL state the type or the list of types to pick from, the list of ids of the entries to pick, or both. It MAY state filters on properties of their data, an ordering by one or more properties, a limit and an offset. A filter SHALL compare a property with a value, with a set of values, or with a range.

#### Scenario: Latest entries of a category
- **GIVEN** a list type whose property `entries` is declared as a selection
- **WHEN** a client submits an item of that type selecting the type `news`, filtered by a category, ordered by date descending, limited to five
- **THEN** the system stores the item with the selection

#### Scenario: Several types
- **WHEN** a client submits an item whose selection picks pages of the types `article` and `event`
- **THEN** the system stores the item with the selection

#### Scenario: Entries named by id
- **WHEN** a client submits an item whose selection picks the pages with three given ids and states no type
- **THEN** the system stores the item with the selection

#### Scenario: Selection of an undefined type
- **WHEN** a client submits content whose selection names a type that has no definition for the kind it picks, alone or in a list
- **THEN** the system responds with status 400 and names the type

#### Scenario: Malformed selection
- **WHEN** a client submits content whose selection has a filter without a property, an ordering with an unknown direction, an empty list of types, an empty list of ids, an id that is not a UUID, an id listed twice, or neither a type nor ids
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

### Requirement: Entries named by id
When a selection lists ids, the system SHALL pick only the listed entries that it holds and that pass the other rules of the selection. Without a stated type, entries of any type of the picked kind SHALL be picked. The entries SHALL be returned in the listed order unless the selection states an ordering. Limit and offset SHALL apply to that order, and the total SHALL count the picked entries before them.

#### Scenario: Entries in the listed order
- **GIVEN** pages A, B and C of different types
- **WHEN** a selection of pages listing the ids of C, A and B is resolved
- **THEN** the pages C, A and B are picked in this order, and the total is three

#### Scenario: Listed entry not held
- **GIVEN** a selection listing the ids of pages A and B, and no page B is stored
- **WHEN** the selection is resolved
- **THEN** only page A is picked, the total is one, and the content holding the selection is delivered

#### Scenario: Listed entries with a type and a limit
- **GIVEN** a selection listing the ids of an article page, an event page and a second article page, stating the type `article` and a limit of one
- **WHEN** the selection is resolved
- **THEN** only the first listed article page is picked, and the total is two

#### Scenario: Listed entries with an ordering
- **WHEN** a selection lists the ids of three article pages and states an ordering by date descending
- **THEN** the three pages are picked, ordered by date and not in the listed order

#### Scenario: Listed embedded item
- **WHEN** a selection of items lists the id of an item embedded in a page
- **THEN** that item is not picked

### Requirement: Selections of pages
The system SHALL pick, for a selection of pages, the stored pages of each stated page type and of all page types derived from them that satisfy every filter, wherever they are in the page tree. When the selection lists ids, the rules for entries named by id SHALL apply as well. A selection of pages MAY be limited to the pages below a given page. Each picked page SHALL be delivered with its id, type, data, metadata and path, and without its slots.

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

#### Scenario: Listed pages below a branch
- **GIVEN** a selection listing the ids of two pages, one below a given section and one elsewhere, limited to the pages below that section
- **WHEN** the selection is resolved
- **THEN** only the page below the section is picked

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
When a selection of pages is delivered as part of a page, the system SHALL NOT pick that page, also when the selection lists its id, and, when that page has an effective locale and the selection lists no ids, SHALL pick only pages with the same effective locale. Both rules SHALL apply before the total, the limit and the offset are computed.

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

#### Scenario: Listed pages in another language
- **GIVEN** a page below the `en-US` branch holding a selection that lists the ids of an `en-US` page and of a `de-DE` page
- **WHEN** the page is delivered
- **THEN** both pages are picked, in the listed order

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

### Requirement: Bounds relative to the day of delivery
A bound of a range filter in a selection in content MAY be a date relative to the day of delivery: today plus a whole number of days, which may be zero or negative. The system SHALL store the bound as given and SHALL resolve it each time it resolves the selection, to that date in the time zone the server is configured with.

#### Scenario: Upcoming events
- **GIVEN** a list whose selection picks pages of type `event` with a filter on `startDate` from today, ordered by `startDate` ascending
- **AND** events starting yesterday, today and tomorrow
- **WHEN** the page holding the list is delivered
- **THEN** the list holds the events of today and tomorrow, in that order, and not the one of yesterday

#### Scenario: The next day
- **GIVEN** the same list, delivered on one day with the event of that day in it
- **WHEN** the page is delivered on the following day without having been written again
- **THEN** the event of the previous day is no longer in the list

#### Scenario: Days before today
- **WHEN** a selection filters `publicationDate` from today minus 30 days
- **THEN** it picks the entries published within the last 30 days, including today

#### Scenario: Time zone of the server
- **GIVEN** a server configured with the time zone `Europe/Berlin`
- **WHEN** a selection with a bound of today is resolved at 23:30 UTC on 11 March 2027
- **THEN** the bound is 12 March 2027, the date in Berlin

### Requirement: Comparing with a relative bound
A relative bound SHALL compare by day: a relative `from` SHALL admit every date and date-time on that day or later, and a relative `to` every date and date-time on that day or earlier. Numbers and booleans SHALL NOT satisfy a relative bound.

#### Scenario: Date-time on the last day
- **GIVEN** an entry whose `startDate` is `2027-03-12T18:00:00+01:00`
- **WHEN** a selection filters `startDate` up to today, resolved on 12 March 2027
- **THEN** the entry is picked

#### Scenario: Number value
- **WHEN** a selection with a relative bound filters a property whose value is a number
- **THEN** that entry is not picked

### Requirement: Malformed relative bounds
The system SHALL reject content whose selection gives a relative date where no range bound is allowed, such as in `equals` or `in`, or a relative bound whose number of days is not a whole number, and SHALL name the violation.

#### Scenario: Relative value in equals
- **WHEN** a client submits content whose selection filters with `equals` set to a relative date
- **THEN** the system responds with status 400 and names the filter

#### Scenario: Fraction of a day
- **WHEN** a client submits content whose selection has a bound of today plus 1.5 days
- **THEN** the system responds with status 400 and names the bound
