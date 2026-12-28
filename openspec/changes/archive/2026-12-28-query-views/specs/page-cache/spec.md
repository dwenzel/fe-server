## MODIFIED Requirements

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
