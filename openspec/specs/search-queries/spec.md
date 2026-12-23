# search-queries Specification

## Purpose

Search queries let visitors and browser applications search the published content through the server: as JSON from a public route, and as a results page rendered with the template set. The search engine stays internal.

## Requirements

### Requirement: Public search query
The system SHALL answer `GET /api/v1/search`, next to the public queries of items and pages, with the hits of a full text search as JSON. The query SHALL take the search text, a locale, filters by type and by section, and a page number and size. Without a locale, the system SHALL search all locales.

#### Scenario: Search in a locale
- **GIVEN** German and English pages containing "heat" are indexed
- **WHEN** a visitor requests `/api/v1/search?q=heat&locale=en-US`
- **THEN** the answer lists the English pages only

#### Scenario: Filter by type
- **WHEN** a visitor requests `/api/v1/search?q=hydrogen&type=press-release`
- **THEN** the answer lists hits of the type `press-release` only

### Requirement: Answer of a search
The answer SHALL state the total number of hits, the page and its size, and per hit its kind (page, item or file), id, type, address, title, a snippet of the text around the found words, and the fields the search section returns for its type. A file hit SHALL name the address of the file and of the content referring to it. When the engine offers counts per filter value, the answer SHALL include them.

#### Scenario: Hit with snippet
- **WHEN** a visitor searches for a word that occurs in the body of an indexed page
- **THEN** the page's hit carries its address, its title and a snippet that contains the word

### Requirement: Limits of a query
The system SHALL reject a query without search text, with a text or filter longer than the configured limits, with an unknown filter, or with a page size above the configured maximum, with status 400 naming the problem. Filter values SHALL be passed to the engine as values, never as query syntax.

#### Scenario: Page size too large
- **WHEN** a visitor requests a page size above the configured maximum
- **THEN** the system answers 400 and names the page size

#### Scenario: Query syntax in a filter
- **WHEN** a visitor passes a type filter that contains engine query syntax
- **THEN** the filter matches only a type with exactly that name

### Requirement: The engine stays internal
The system SHALL be the only client of the search engine. Visitors SHALL NOT be able to reach the engine, send it their own queries, or learn its address from an answer.

#### Scenario: Engine error
- **WHEN** the engine answers a query with an error that names its address
- **THEN** the visitor receives status 503 without the engine's message or address

### Requirement: Search unavailable
When search is off or the engine does not answer within the configured time, the system SHALL answer the search query with status 503 and SHALL render results pages with an empty result marked as unavailable.

#### Scenario: Engine down
- **GIVEN** the engine is unreachable
- **WHEN** a visitor requests `/api/v1/search?q=heat`
- **THEN** the system answers 503

### Requirement: Results pages
A page whose type the search section names as results type SHALL be rendered with the hits of the query given in its address, in its own locale, using its template. The template SHALL receive the search text, the filters, the hits, the totals and the paging. Without a query in the address, the page SHALL be rendered without hits.

#### Scenario: Search box submits to the results page
- **GIVEN** a page `/search/` of the results type in the German locale
- **WHEN** a visitor requests `/search/?q=wind`
- **THEN** the page is rendered with the German hits for "wind"

### Requirement: Results pages and the page cache
A results page with a query in its address SHALL NOT be taken from or stored in the page cache. Without a query it SHALL be cached like any page.

#### Scenario: Two different searches
- **WHEN** a visitor requests `/search/?q=wind` and then `/search/?q=solar`
- **THEN** the second answer shows the hits for "solar"
