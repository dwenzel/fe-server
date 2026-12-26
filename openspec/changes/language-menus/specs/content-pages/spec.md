## ADDED Requirements

### Requirement: Translation of a page
A page MAY carry `translationOf`, the id of the page it is a translation of. A page and the pages whose `translationOf` names it SHALL form one translation group. The system SHALL reject a `translationOf` that is not a page id or that names the page itself, SHALL NOT require the named page to be stored, and SHALL store and deliver `translationOf` with the page.

#### Scenario: English translation of a German page
- **WHEN** a client writes a page with locale `en-US` and `translationOf` naming a German page
- **THEN** the system stores the page and delivers it with that `translationOf`

#### Scenario: Not an id
- **WHEN** a client writes a page whose `translationOf` is not in the form of a page id
- **THEN** the system responds with status 400 and names `translationOf`

#### Scenario: Translation of itself
- **WHEN** a client writes a page whose `translationOf` is its own id
- **THEN** the system responds with status 400 and names `translationOf`

#### Scenario: Original published later
- **WHEN** a translation is published before the page it names
- **THEN** the system stores the translation
