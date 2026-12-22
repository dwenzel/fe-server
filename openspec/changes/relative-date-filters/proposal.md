# Proposal

## Why

Some lists depend on the day they are shown, not on when they were published: a teaser of upcoming events shows the events that start today or later. A selection can filter by a range today, but only with fixed bounds, so such a list would show past events until its page is published again. The server resolves selections at every delivery already; it can also resolve "today" then, in the time zone it is configured with.

## What Changes

- A bound of a range filter (`from`, `to`) in a selection MAY be a date relative to the day of delivery: today, or today plus or minus a number of days, written as `{ "today": <days> }` (for example `{ "today": 0 }`, `{ "today": -30 }`).
- The server resolves a relative bound each time it resolves the selection, to the date of that day in the server's time zone (`TIME_ZONE`, default UTC). The stored selection keeps the relative bound.
- A relative `from` includes the whole day and everything later; a relative `to` includes the whole day and everything earlier. Stored dates (`2027-03-12`) and date-times (`2027-03-12T10:00:00+01:00`) both compare by their day.
- A relative bound is accepted only as a range bound, not for `equals` or `in`, and must be a whole number of days. Malformed relative bounds are rejected with status 400.
- The public query keeps fixed values only: its client knows the date it wants.
- The server has no cache of rendered pages. A future cache of pages or selections must not serve a result resolved on an earlier day.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `content-selections`: range filters accept bounds relative to the day of delivery, resolved in the server's time zone at each delivery.

## Impact

- `src/services/content/selections.js`: the selection schema (`from`/`to` also accept `{ today: integer }`), the check of filters, and the resolution of relative bounds before a selection is applied or passed to the repository.
- `src/services/content/` selection resolver: resolves relative bounds with the configured time zone (`src/config/time.js`) and the current date; the repositories (memory, SQLite) receive fixed bounds only and do not change.
- `spec/feServerAPI.yaml`: the `Selection` schema documents relative bounds.
- `README.md`: selections section.
- Tests: unit tests for validation and resolution (including the time zone and the day boundary), the repository contract with resolved bounds, a functional test of a page whose list of upcoming entries follows the day.
- Sources: a mapping can now write `from: { today: 0 }`, for example for a teaser of upcoming events. Existing selections are unaffected.
