## ADDED Requirements

### Requirement: Record pages in the manifest
The system SHALL check the record pages a manifest declares when the set is validated. It SHALL refuse to activate a set whose declaration names a type that is not a page type of the set, lacks `endpoint` or `key`, names an invalid endpoint name, gives `match` a value other than `whole`, `last` or `first`, gives an empty `separator`, or gives a `segment` that is not a valid slug. Each problem SHALL name the page type and the option.

#### Scenario: Unknown page type
- **GIVEN** a manifest whose `records` names the type `job`, which is an item type of the set
- **WHEN** the set is validated
- **THEN** activation is refused, and the problem names `job` and the option `records`

#### Scenario: Missing key
- **GIVEN** a record page declaration without `key`
- **WHEN** the set is validated
- **THEN** activation is refused, and the problem names the page type and `key`

#### Scenario: Set without record pages
- **GIVEN** a manifest without `records`
- **WHEN** the set is validated
- **THEN** no problem is reported for record pages and every address below a page is resolved as before

### Requirement: The name record is reserved
A set with record pages SHALL NOT use `record` as the name of shared data or of a menu; the system SHALL refuse to activate such a set and name `record`.

#### Scenario: Reserved name
- **GIVEN** a set with record pages that publishes shared data named `record`
- **WHEN** the set is validated
- **THEN** activation is refused, and the problem names `record`

### Requirement: Endpoints of record pages that the server does not configure
When a set is activated whose record page names an endpoint the server does not configure, the system SHALL log a warning naming the page type and the endpoint, activate the set, and answer the record addresses of such pages with 404.

#### Scenario: Endpoint not configured
- **GIVEN** a set whose record page names the endpoint `jobs`, and a server without that endpoint
- **WHEN** the set is activated
- **THEN** the server logs a warning naming the page type and `jobs`, and record addresses of such pages answer 404
