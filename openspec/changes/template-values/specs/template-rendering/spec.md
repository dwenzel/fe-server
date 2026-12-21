## ADDED Requirements

### Requirement: Building objects in templates
The system SHALL offer Handlebars templates a helper that returns its named arguments as a new object, so that a template can pass nested values to another template. The helper SHALL be nestable, and its values SHALL be any value, including the results of other helpers.

#### Scenario: Teaser with a kicker
- **GIVEN** a page entry whose data holds `teaser.headline`, `teaser.docType` and the date `2027-03-12` under `teaser.publicationDate`
- **WHEN** a template renders the teaser template with an object of `headline`, and a `kicker` object of `docType` and the date formatted with `dd.MM.yy`
- **THEN** the teaser template sees `headline`, `kicker.docType` and `kicker.publicationDate` as `12.03.27`

#### Scenario: Without arguments
- **WHEN** a template calls the helper without named arguments
- **THEN** it passes an empty object

### Requirement: Counting days between dates
The system SHALL offer Handlebars templates a helper that gives the number of calendar days from one date or date-time to another, as seen in the configured time zone. The number SHALL be negative when the second lies before the first. When either value is not a date or date-time in ISO 8601, the helper SHALL give no value.

#### Scenario: Event over three days
- **WHEN** a template counts the days from `2027-03-12` to `2027-03-14`
- **THEN** the helper gives 2

#### Scenario: Date-times near midnight
- **GIVEN** a server configured with the time zone `Europe/Berlin`
- **WHEN** a template counts the days from `2027-03-12T22:30:00Z` to `2027-03-13T00:30:00Z`
- **THEN** the helper gives 0

#### Scenario: Not a date
- **WHEN** a template counts the days to a missing value
- **THEN** the helper gives no value and the page is delivered
