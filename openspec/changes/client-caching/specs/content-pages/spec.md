## ADDED Requirements

### Requirement: Page cache lifetime
A page MAY carry a `cache` object with `maxAge`, a whole number of seconds from 0 to 31536000: how long browsers and other caches may keep the delivered page. The system SHALL reject a page whose `cache` is not such an object or holds other properties, naming the location, and SHALL store and deliver it with the page.

#### Scenario: Lifetime of a day
- **WHEN** a client writes a page with `cache: { maxAge: 86400 }`
- **THEN** the system stores the page and delivers it with that `cache`

#### Scenario: Invalid lifetime
- **WHEN** a client writes a page with `cache: { maxAge: -1 }` or `cache: { lifetime: 60 }`
- **THEN** the system rejects the page and names the location

#### Scenario: No lifetime
- **WHEN** a client writes a page without `cache`
- **THEN** the system stores the page, and its answers use the operator's default
