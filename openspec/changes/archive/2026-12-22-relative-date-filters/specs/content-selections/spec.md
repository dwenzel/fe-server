## ADDED Requirements

### Requirement: Bounds relative to the day of delivery
A bound of a range filter in a selection in content MAY be a date relative to the day of delivery: today plus a whole number of days, which may be zero or negative. The system SHALL store the bound as given and SHALL resolve it each time it resolves the selection, to that date in the time zone the server is configured with.

#### Scenario: Upcoming events
- **GIVEN** a list whose selection picks pages of type `event` with a filter on `startDate` from today, ordered by `startDate` ascending
- **AND** events starting yesterday, today and tomorrow
- **WHEN** the page holding the list is delivered
- **THEN** the list holds the events of today and tomorrow, in that order, and not the one of yesterday

#### Scenario: The next day
- **GIVEN** the same list, delivered on one day with the event of that day in it
- **WHEN** the page is delivered on the following day without having been written again
- **THEN** the event of the previous day is no longer in the list

#### Scenario: Days before today
- **WHEN** a selection filters `publicationDate` from today minus 30 days
- **THEN** it picks the entries published within the last 30 days, including today

#### Scenario: Time zone of the server
- **GIVEN** a server configured with the time zone `Europe/Berlin`
- **WHEN** a selection with a bound of today is resolved at 23:30 UTC on 11 March 2027
- **THEN** the bound is 12 March 2027, the date in Berlin

### Requirement: Comparing with a relative bound
A relative bound SHALL compare by day: a relative `from` SHALL admit every date and date-time on that day or later, and a relative `to` every date and date-time on that day or earlier. Numbers and booleans SHALL NOT satisfy a relative bound.

#### Scenario: Date-time on the last day
- **GIVEN** an entry whose `startDate` is `2027-03-12T18:00:00+01:00`
- **WHEN** a selection filters `startDate` up to today, resolved on 12 March 2027
- **THEN** the entry is picked

#### Scenario: Number value
- **WHEN** a selection with a relative bound filters a property whose value is a number
- **THEN** that entry is not picked

### Requirement: Malformed relative bounds
The system SHALL reject content whose selection gives a relative date where no range bound is allowed, such as in `equals` or `in`, or a relative bound whose number of days is not a whole number, and SHALL name the violation.

#### Scenario: Relative value in equals
- **WHEN** a client submits content whose selection filters with `equals` set to a relative date
- **THEN** the system responds with status 400 and names the filter

#### Scenario: Fraction of a day
- **WHEN** a client submits content whose selection has a bound of today plus 1.5 days
- **THEN** the system responds with status 400 and names the bound
