# Spec Delta

## MODIFIED Requirements

### Requirement: Writes clear the cache
After every write that can change delivered content, the system SHALL remove from the page cache every page whose delivered content could change by the write, before the write is answered, and SHALL keep the others. A response rendered while a write it depends on happened SHALL NOT be stored. Creating, removing or moving a page, changing a page's address segment, and activating a template set SHALL clear the whole cache.

#### Scenario: Changed page
- **GIVEN** `/about` was delivered from the cache
- **WHEN** a client replaces the page and a visitor requests `/about`
- **THEN** the visitor receives the new content, with `X-Cache: MISS`

#### Scenario: Change of another page
- **GIVEN** `/news` lists the latest news pages and was delivered from the cache
- **WHEN** a client creates a news page and a visitor requests `/news`
- **THEN** the list contains the new page

#### Scenario: Shared document
- **GIVEN** pages were delivered from the cache
- **WHEN** a client replaces the shared document `footer`
- **THEN** the next request for any page renders it with the new footer

#### Scenario: Write during rendering
- **WHEN** a page is written while a request for a page that depends on it is being rendered
- **THEN** that response is delivered but not stored

## ADDED Requirements

### Requirement: Unaffected pages stay cached
A write SHALL NOT remove a cached page whose delivered content cannot change by it. A change of a page's content that leaves its navigation and its place in the tree unchanged SHALL remove only that page and the pages that show its content, such as lists that select it or teasers that name it.

#### Scenario: Republished page without navigation change
- **GIVEN** `/about` and `/contact` were delivered from the cache, and neither shows the other
- **WHEN** a client replaces `/about` with new body text and the same menu title
- **THEN** `/contact` is still delivered from the cache, with `X-Cache: HIT`

#### Scenario: Write during rendering of an unaffected page
- **WHEN** a page is written while a request for a page that does not depend on it is being rendered
- **THEN** that response is stored

### Requirement: Navigation changes reach the menus
A change of a page's menu title, position or hidden flag SHALL remove the cached pages whose menus or breadcrumbs show that page or would show it.

#### Scenario: New menu title
- **GIVEN** the pages of a section show a tree menu of that section and were delivered from the cache
- **WHEN** a client changes the menu title of a page in that section
- **THEN** the next request for any page of the section shows the new title, and pages of other sections stay cached

### Requirement: Independent items reach the pages that show them
Writing or removing an independent item SHALL remove the cached pages that show it by id, and the pages whose selections can pick an item of its type.

#### Scenario: New news item
- **GIVEN** `/news` selects independent items of the type `news`, and `/about` selects none
- **WHEN** a client publishes an independent `news` item
- **THEN** `/news` is rendered anew and `/about` is still delivered from the cache

### Requirement: Shared documents reach the pages that use them
Writing or removing a shared document SHALL remove the cached pages whose rendering used that document in that locale.

#### Scenario: English labels changed
- **GIVEN** German and English pages were delivered from the cache, and the shared document `lang` exists per locale
- **WHEN** a client replaces the English `lang` document
- **THEN** the English pages are rendered anew and the German pages are still delivered from the cache
