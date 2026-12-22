## ADDED Requirements

### Requirement: Formatting file sizes in templates
The system SHALL offer Handlebars templates a helper that formats a number of bytes as a size with the largest unit, of bytes, kilobytes, megabytes, gigabytes and terabytes, in which the size is at least one. The number and unit SHALL be written in the effective locale of the page being rendered or in a locale passed to the helper. When the value is not a number of zero or more, the helper SHALL render nothing.

#### Scenario: Size in a German page
- **GIVEN** a page with locale `de-DE` whose data holds the size `1294336`
- **WHEN** its template formats the size
- **THEN** the page shows `1,23 MB`

#### Scenario: Size in an English page
- **WHEN** a template of a page with locale `en-US` formats the size `1294336`
- **THEN** the page shows `1.23 MB`

#### Scenario: Small file
- **WHEN** a template of a page with locale `de-DE` formats the size `512`
- **THEN** the page shows `512 Byte`

#### Scenario: Not a size
- **WHEN** a template formats a missing value, a text or a negative number
- **THEN** the helper renders nothing and the page is delivered

### Requirement: Options of file size formatting
A unit SHALL be 1,024 of the next smaller one unless the call states 1,000. The number SHALL have at most two decimals unless the call states another number, without trailing zeros.

#### Scenario: Decimal units
- **WHEN** a template of a page with locale `en-US` formats the size `1500000` with units of 1,000
- **THEN** the page shows `1.5 MB`

#### Scenario: Fewer decimals
- **WHEN** a template of a page with locale `en-US` formats the size `1294336` with at most one decimal
- **THEN** the page shows `1.2 MB`
