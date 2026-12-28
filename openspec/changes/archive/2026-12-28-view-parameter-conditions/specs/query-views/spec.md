## MODIFIED Requirements

### Requirement: Query parameters of the application
A view SHALL accept exactly the query parameters it declares. Each declared parameter SHALL set the part of the selection it binds to (types, a filter on a property, limit, offset or locale), through its value map if it has one, SHALL be ignored if declared so, or SHALL only fill placeholders of shared parts if bound to `path`. A parameter the view does not declare, a value outside a value map, or a malformed value SHALL be answered with 400 naming the parameter.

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

## ADDED Requirements

### Requirement: Conditions chosen by a parameter
A parameter bound to a filter SHALL accept, in its value map, conditions in the form of selection filters (`equals`, `in`, or a range with `from` and/or `to`, bounds possibly relative to the day of delivery) besides plain values, and MAY declare `absent`, a value or condition that SHALL apply when the request does not give the parameter.

#### Scenario: Condition relative to the day
- **GIVEN** a view binds `archive` to a filter on `archiveDate` with the value map `1` → `{ to: { today: -1 } }` and `absent: { from: { today: 0 } }`, and pages with archive dates yesterday and tomorrow are published
- **WHEN** a client requests `/views/media?archive=1`
- **THEN** the answer lists the page archived yesterday and not the other

#### Scenario: Condition when the parameter is absent
- **GIVEN** the same view
- **WHEN** a client requests `/views/media`
- **THEN** the answer lists the page with tomorrow's archive date and not the other

### Requirement: Shared parts chosen by a parameter
A shared part of the answer MAY be given as `path` and `fallback`. Placeholders `{<parameter>}` in `path` SHALL take the raw value of that declared parameter. When a placeholder's parameter is absent, or the document or path does not exist, the system SHALL read the part from `fallback`, and SHALL leave the key out if that does not exist either. A placeholder value other than letters, digits, `-` and `_` SHALL be answered with 400 naming the parameter.

#### Scenario: Shared part chosen by a parameter
- **GIVEN** a view that declares `siteId` and has `shared: { settings: { path: "mediaLibrary.sites.{siteId}.settings", fallback: mediaLibrary.sites.default.settings } }`, and the shared document has settings for the sites `1` and `default`
- **WHEN** a client requests `/views/media?siteId=1`
- **THEN** `settings` holds the settings of site `1`

#### Scenario: Fallback
- **GIVEN** the same view
- **WHEN** a client requests `/views/media` or `/views/media?siteId=7`, and the document has no site `7`
- **THEN** `settings` holds the settings of `default`

#### Scenario: Value that is not a name
- **WHEN** a client requests `/views/media?siteId=__proto__.x`
- **THEN** the response has status 400 and names `siteId`
