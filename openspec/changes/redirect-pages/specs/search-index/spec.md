## MODIFIED Requirements

### Requirement: Documents of pages
The system SHALL build one index document for every stored page whose type the active set's search section names and that has no `redirect`. The document SHALL carry the page's id, type, locale, address, the id of its section start page, and the fields the search section maps for that type.

#### Scenario: Page of an indexed type
- **GIVEN** the search section names the page type `article` with its `title` as title and `teaser` as summary
- **WHEN** a page of type `article` is published
- **THEN** the engine receives a document with the page's id, type `article`, its locale, its address, its section, its title and its summary

#### Scenario: Page of a type not named
- **WHEN** a page of a type the search section does not name is published
- **THEN** no document is built for it

#### Scenario: Redirect page
- **WHEN** a page of an indexed type is published with `redirect`
- **THEN** no document is built for it, and a document built for it before is removed
