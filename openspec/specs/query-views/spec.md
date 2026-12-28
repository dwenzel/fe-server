# query-views Specification

## Purpose

Query views let a template set declare JSON answers for applications in the browser, served by the server at `/views/<name>` from published pages, items and shared documents, so such applications need no request to the source system.

## Requirements

### Requirement: Views declared by the template set
The system SHALL serve each view that the active template set declares under `views` in its manifest at `GET /views/<name>`, without authentication, as JSON. A request for a name the active set does not declare SHALL be answered with 404. Methods other than GET and HEAD SHALL be answered with 405.

#### Scenario: Declared view
- **GIVEN** the active set declares a view `media`
- **WHEN** a client requests `GET /views/media`
- **THEN** the response has status 200 and the content type `application/json`

#### Scenario: Unknown view
- **WHEN** a client requests `GET /views/unknown`
- **THEN** the response has status 404

#### Scenario: Read-only
- **WHEN** a client sends `POST /views/media`
- **THEN** the response has status 405 and no content changes

### Requirement: Entries come from a selection
A view with a `selection` SHALL pick its entries as a selection in content with the same pick, types, filters, order, branch and relative dates picks them, from published content only. A view's `limit` MAY exceed the maximum of the public query, up to the setting `VIEW_MAX_ITEMS` (default 2000); a view without a limit SHALL answer at most that many entries.

#### Scenario: Pages of several types, newest first
- **GIVEN** a view picks pages of the types `article` and `press-release`, ordered by `sortDate` descending, with limit 1000, and 355 such pages are published
- **WHEN** a client requests the view
- **THEN** the answer lists the 355 pages, newest first

#### Scenario: Unpublished content stays out
- **GIVEN** a page of a picked type was removed
- **WHEN** a client requests the view
- **THEN** the answer does not contain it

### Requirement: Query parameters of the application
A view SHALL accept exactly the query parameters it declares. Each declared parameter SHALL set the part of the selection it binds to (types, a filter on a property, limit, offset or locale), through its value map if it has one, or SHALL be ignored if declared so. A parameter the view does not declare, a value outside a value map, or a malformed value SHALL be answered with 400 naming the parameter.

#### Scenario: Types by the application's numbers
- **GIVEN** a view binds the parameter `selection` to the types, as a list, with the value map `301` → `article`, `304` → `press-release`
- **WHEN** a client requests `/views/media?selection=304`
- **THEN** the answer lists only pages of the type `press-release`

#### Scenario: Ignored parameter
- **GIVEN** a view declares `siteId` as ignored
- **WHEN** a client requests `/views/media?siteId=1`
- **THEN** the answer is the same as without the parameter

#### Scenario: Undeclared parameter
- **WHEN** a client requests `/views/media?foo=1` and the view does not declare `foo`
- **THEN** the response has status 400 and names `foo`

#### Scenario: Value outside the map
- **WHEN** a client requests `/views/media?selection=999` and `999` is not in the value map
- **THEN** the response has status 400 and names `selection`

### Requirement: Entries in the shape of the application
The system SHALL shape each entry of a view by the view's `entries` options with the rules of selection bindings in type definitions: an entry starts from a copy of the object at `entryBase`, and each key of `entryData` is set, possibly nested, from its path; values the entry lacks are left out. Without these options an entry SHALL have the default shape of selection entries.

#### Scenario: Base and an extra value
- **GIVEN** a view with `entryBase: data.mediaEntry` and `entryData: { link.href: path }`, and a picked page at `/news/x` whose `data.mediaEntry` is `{ "title": "X", "categories": [17] }`
- **WHEN** a client requests the view
- **THEN** the entry is `{ "title": "X", "categories": [17], "link": { "href": "/news/x" } }`

### Requirement: The wrapper of the answer
The system SHALL build the answer as an object with the entries under the key the view names (default `entries`), the total number of matches under the key `total` names if the view names one, the fixed `values` of the view, and each key of `shared` filled from the named path of a shared document in the view's locale. A shared document or path that does not exist SHALL leave its key out. A view without a `selection` SHALL answer with its fixed values and shared parts only.

#### Scenario: Entries, total and shared settings
- **GIVEN** a view with `answer: { entries: data, total: numFound, shared: { settings: mediaLibrary.settings } }` and a shared document `mediaLibrary` with `settings`
- **WHEN** a client requests the view
- **THEN** the answer has the keys `data`, `numFound` and `settings`, and no others

#### Scenario: Definitions only
- **GIVEN** a view without a selection and with `answer: { shared: { filters: mediaLibrary.filters } }`
- **WHEN** a client requests the view
- **THEN** the answer is `{ "filters": … }` with the filters of the shared document

### Requirement: Locale of a view
The system SHALL pick pages and read shared documents in one locale: the value of the parameter bound to the locale, otherwise the view's own `locale`, otherwise the first locale of the setting `LOCALES`; without `LOCALES`, pages of every locale and the shared documents without locale.

#### Scenario: Locale by parameter
- **GIVEN** a view binds the parameter `locale` to the locale, and English and German pages are published
- **WHEN** a client requests `/views/media?locale=en-US`
- **THEN** the answer lists only English pages and the shared parts come from the English shared document

#### Scenario: Fixed locale
- **GIVEN** a view `media-en` with `locale: en-US`
- **WHEN** a client requests `/views/media-en`
- **THEN** the answer lists only English pages
