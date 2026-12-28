# page-cache Specification

## Purpose

The page cache keeps rendered page responses between requests, so that a page is rendered once and then served from memory until a content write, a template set activation, its lifetime or the end of the day makes it outdated. It never serves content that differs from what rendering would deliver.

## Requirements

### Requirement: Rendered pages are kept between requests
When the page cache is on, the system SHALL keep the response to a GET request for a page path, in the format it was delivered in, and SHALL answer later GET and HEAD requests for the same path and format from it until the entry is cleared or expires. The delivered content SHALL be the same as without the cache.

#### Scenario: Second request
- **GIVEN** the page cache is on and a page at `/about` has not been requested since the last write
- **WHEN** a visitor requests `/about` twice
- **THEN** both responses are equal, the first carries the header `X-Cache: MISS` and the second `X-Cache: HIT`

#### Scenario: Formats are kept apart
- **WHEN** a client requests `/about` as HTML and then as JSON
- **THEN** each receives its own format, and neither is served from the entry of the other

### Requirement: What is not kept
The system SHALL NOT store or serve from the cache: requests with a query string, requests other than GET and HEAD, responses with a status other than 200, and requests to the API and to static files. Answers of views declared by the template set are the exception for the query string: they SHALL be kept per view and normalised query string (parameters sorted by name), and SHALL be cleared by every write that could change them, as pages that show selections and shared data are.

#### Scenario: Query string
- **WHEN** a visitor requests `/search?q=energy`
- **THEN** the page is rendered for the request and the response carries `X-Cache: MISS`

#### Scenario: Unknown path
- **WHEN** a visitor requests a path that matches no page, twice
- **THEN** both responses are 404 and neither is served from the cache

#### Scenario: View answers are kept per query string
- **GIVEN** the page cache is on and the set declares a view `media`
- **WHEN** a client requests `/views/media?selection=304&siteId=1` and then `/views/media?siteId=1&selection=304`
- **THEN** the second response carries `X-Cache: HIT` and is equal to the first

#### Scenario: A write clears a view answer
- **GIVEN** an answer of the view `media`, which picks pages of the type `article`, is kept
- **WHEN** a page of the type `article` is published
- **THEN** the next request for the view carries `X-Cache: MISS` and lists the new page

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

### Requirement: Entries expire
Every entry SHALL expire after the configured lifetime, and at the latest at the next midnight in the time zone of the server, so content that depends on the day is rendered again on the new day.

#### Scenario: Midnight
- **GIVEN** a server in the time zone `Europe/Berlin` that stored `/events` at 23:50 local time with a lifetime of one day
- **WHEN** a visitor requests `/events` at 00:05 local time
- **THEN** the page is rendered again

#### Scenario: Lifetime
- **GIVEN** a lifetime of 60 seconds
- **WHEN** a page stored at 10:00:00 is requested at 10:01:01 on the same day
- **THEN** the page is rendered again

### Requirement: Configuration
The system SHALL read the page cache settings from the environment at start: the backend (`PAGE_CACHE`: `memory` or `off`, default `memory`), the lifetime in seconds (`PAGE_CACHE_LIFETIME`, default 86400) and, for the memory backend, the largest size in megabytes (`PAGE_CACHE_MAX_SIZE`, default 256). It SHALL refuse to start with an unknown backend or a value that is not a positive whole number, and name the setting.

#### Scenario: Off
- **GIVEN** `PAGE_CACHE=off`
- **WHEN** a visitor requests a page twice
- **THEN** both responses are rendered and carry `X-Cache: MISS`

#### Scenario: Unknown backend
- **WHEN** the server starts with `PAGE_CACHE=disk`
- **THEN** it stops and names `PAGE_CACHE` and the backends it knows

### Requirement: Size limit of the memory backend
The memory backend SHALL keep the total size of its entries within the configured limit by dropping the entries used least recently first.

#### Scenario: Full cache
- **GIVEN** a memory backend whose entries fill its limit
- **WHEN** a new page is stored
- **THEN** the entries used least recently are dropped until the new one fits, and an entry larger than the limit is not stored

### Requirement: Compressed copies of cached pages
When compression is on, the page cache SHALL keep a compressed copy of a cached page for each encoding requested for it (brotli, gzip). It SHALL make the copy at most once per entry and encoding, and serve later hits in that encoding from it without compressing again. A copy SHALL be cleared, expire and count against the size limit together with its entry.

#### Scenario: Second hit in the same encoding
- **GIVEN** a page in the cache and a first request for it with `Accept-Encoding: br`
- **WHEN** a second request with `Accept-Encoding: br` arrives
- **THEN** it is served from the kept brotli copy, with `X-Cache: HIT` and `Content-Encoding: br`

#### Scenario: Write clears the copies
- **GIVEN** a page kept with a gzip copy
- **WHEN** a page is written
- **THEN** the next request in gzip renders the page again and carries `X-Cache: MISS`

#### Scenario: Compression off
- **GIVEN** `COMPRESSION=off`
- **WHEN** a page is served from the cache
- **THEN** no compressed copy is kept and the response is not compressed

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

### Requirement: Translations reach the language menus
When the active set declares a languages menu, a republication of a stored page that changes its `translationOf` SHALL remove the cached pages of the translation group it leaves and of the group it joins. Pages of other groups SHALL stay cached. Publishing a new translation, removing one, or changing a page's path or locale already clears the whole cache, as "Writes clear the cache" states.

#### Scenario: Stored page becomes a translation
- **GIVEN** a German page delivered from the cache with a languages menu that lists only itself, and a stored English page that names no original
- **WHEN** the English page is republished with `translationOf` naming the German page
- **THEN** the next request for the German page lists the English page, and a cached page of another group is still delivered from the cache

#### Scenario: Translation moves to another group
- **WHEN** a page is republished with a `translationOf` that names a page of another group
- **THEN** the cached pages of both groups are removed

#### Scenario: New translation
- **WHEN** a new English translation of a cached German page is published
- **THEN** the next request for the German page lists the English page
