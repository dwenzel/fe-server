## ADDED Requirements

### Requirement: Date formatting in templates
The system SHALL offer Handlebars templates a helper that formats a date or a date-time with an ICU/Unicode date pattern given in the call, such as `dd.MM.yyyy`, `EEEE` or `d. MMMM yyyy, HH:mm`. Names of months and weekdays SHALL be given in the effective locale of the page being rendered, or in a locale passed to the helper. The data handed to templates SHALL keep the values as published.

#### Scenario: Pattern from the call
- **GIVEN** a page with locale `de-DE` whose data holds the date `2027-03-12`
- **WHEN** its template formats the date with the pattern `EEEE, d. MMMM yyyy`
- **THEN** the page shows `Freitag, 12. März 2027`

#### Scenario: Pattern from shared labels
- **GIVEN** shared data `lang` holding the pattern `dd.MM.yyyy` under `dateFormat` for `de-DE` and `MM/dd/yyyy` for `en-US`
- **WHEN** templates of a German and an English page format the same date with the pattern taken from `lang`
- **THEN** the pages show `12.03.2027` and `03/12/2027`

### Requirement: Date values in templates
The system SHALL format a date without a time as that calendar day, and a date-time in the time zone the server is configured with. A value that is not a date or date-time in ISO 8601 SHALL render as an empty string.

#### Scenario: Date-time in the configured time zone
- **GIVEN** a server configured with the time zone `Europe/Berlin`
- **WHEN** a template formats `2027-03-12T17:30:00Z` with the pattern `HH:mm`
- **THEN** it shows `18:30`

#### Scenario: Not a date
- **WHEN** a template formats a value that is missing or not an ISO 8601 date
- **THEN** the helper renders nothing and the page is delivered

### Requirement: Comparing dates in templates
The system SHALL offer Handlebars templates a helper that tells whether two dates or date-times fall in the same year, the same month of the same year, or on the same day, as seen in the configured time zone. Templates compose ranges of dates from it and the date formatting.

#### Scenario: Range within a month
- **GIVEN** an event from `2027-03-12` to `2027-03-14`
- **WHEN** its template tests whether both dates share the month and formats the start with `d.` and the end with `d. MMMM yyyy`
- **THEN** the page can show `12.–14. März 2027`

#### Scenario: Range across years
- **WHEN** a template tests whether `2027-12-30` and `2028-01-02` share the year
- **THEN** the helper answers no

### Requirement: Shortening text in templates
The system SHALL offer Handlebars templates a helper that shortens a text to a given number of characters. When a suffix is given and the text is longer, the system SHALL cut it at the last word boundary within the length and append the suffix. Without a suffix the text SHALL be cut at exactly the length.

#### Scenario: Teaser text with suffix
- **WHEN** a template shortens a text of 300 characters to 200 with the suffix `...`
- **THEN** it shows the words that fit within 200 characters followed by `...`

#### Scenario: Short text
- **WHEN** a template shortens a text of 50 characters to 200 with a suffix
- **THEN** it shows the text unchanged and without the suffix

#### Scenario: Without suffix
- **WHEN** a template shortens a text to 40 characters without a suffix
- **THEN** it shows the first 40 characters
