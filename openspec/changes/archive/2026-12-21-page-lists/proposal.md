# Proposal

## Why

Lists of pages, such as teaser lists of the latest articles, events and publications, are the first case where the server computes content at delivery time. It is also the case the comparison with TYPO3 is about. Projects often keep such content as pages of several kinds, and their dynamic teaser lists:

- pick several kinds at once;
- never show the page they sit on;
- show only pages in the visitor's language;
- format dates in many ways.

Today a page selection names one type, picks the page holding it like any other, ignores languages, and templates have no way to format a date.

## What Changes

**Page selections**
- **BREAKING**: a page selection never picks the page that holds it. The current rule says that page is picked like any other. No use case for that was found: TYPO3's dynamic teaser lists always leave it out.
- A page selection picks only pages with the same effective locale as the page holding it. Pages are not restricted when the holding page has no locale.
- The public query of pages accepts an optional `locale`. With it, only pages of that effective locale are returned.

**Selections of items and pages**
- A selection may name several types instead of one. Each type includes the types derived from it.
- The public query accepts several types as well.

**Template helpers** (Handlebars)
- `formatDate`: formats a date or date-time value with an ICU/Unicode pattern given per call, such as `dd.MM.yyyy`, `EEEE` or `d. MMMM yyyy, HH:mm`. Month and day names come out in the locale of the page, or in a locale given to the helper.
  - Sets can keep named patterns per locale in their shared language document, such as `dateFormat`, `timeFormat` and so on.
  - The data keeps the raw ISO values, so apps and template logic can use them.
- `sameDate`: tells whether two dates share the year, the month or the day. Templates compose ranges such as `12.–14. März 2027` from it and `formatDate`.
- `truncate` gets an optional suffix. With a suffix it cuts at the last word boundary before the length and appends the suffix. Without one it behaves as today.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `content-selections`: several types per selection; page selections leave out the holding page and keep to its locale; the public query takes several types and a locale.
- `template-rendering`: helpers to format and compare dates, and truncation with a suffix.

## Impact

- **Code:**
  - `src/services/content/selections.js`: schema, type checks, resolver with the holding page;
  - `src/services/content/delivery.js`: passes the holding page and its locale;
  - `src/services/storage/*-repository.js`: type lists, holder exclusion, effective locale in `selectPages`;
  - `src/routers/queryRouter.js`: `type` list, `locale`;
  - `src/services/templates/handlebars-helpers.js` and the Handlebars set renderer: helpers and the page's locale for them;
  - `src/config`: time zone for date-times.
- **API:** additive, except the holding page being left out of page selections.
- **Clients:**
  - Template sets can format dates and use type lists.
  - Publishers send raw dates (ISO 8601) and, where the source has them, pages of several page types.
- **Documentation:** README sections on selections and helpers; OpenAPI for the query parameters.
- **Not affected:** item selections other than accepting several types. Pug sets do not get the helpers in this change.
