# Proposal

## Why

Frontend templates often expect nested values that the content does not hold as such. A teaser component is an example. It expects:
- a kicker `{ docType, publicationDate }`;
- event dates `{ start: { day, date, time }, end: { day, date, time, moreThanTwoDays } }`.

In TYPO3 the CMS typically builds these with formatted strings. With Fortlet the data keeps raw dates, and templates format them (`formatDate`, change `page-lists`).

Handlebars templates can format a value, but cannot build an object to pass on to another template. A set then has two poor choices:
- copy the frontend's template and flatten it, so the copy can drift from the frontend;
- or ask the publisher for preformatted strings, which gives up raw data.

The teaser also tells whether an event lasts more than two days. That needs the number of days between two dates, which `sameDate` does not give.

## What Changes

- **`object`:** returns its named arguments as a new object, for example `(object headline=teaser.headline kicker=(object docType=teaser.docType))`. It can be nested, and its values may be any value.
- **`daysBetween`:** the number of calendar days from one date or date-time to another, as seen in the configured time zone (`TIME_ZONE`). It is negative when the second lies before the first, and empty when either value is not a date.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `template-rendering`: helpers to build objects and to count days between dates.

## Impact

- **Code:** `src/services/templates/handlebars-helpers.js` and `date-helpers.js`, with unit tests; the README helper table.
- **Template sets:** additive. Sets can build such values for frontend templates without copying them.
