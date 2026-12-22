# Design

## Context

- Selections are stored with the content that holds them and resolved at every delivery by the selection resolver (`src/services/content/selections.js`). It hands the selection to the content store: the SQLite repository turns filters into SQL (`select()`), the memory repository applies them in JavaScript (`applySelection`).
- Range filters (`from`, `to`) compare strings by code point, so ISO dates and date-times sort in time order; a bound and a value of different JSON types never match.
- The server has a configured time zone (`TIME_ZONE`, `src/config/time.js`) that the date helpers of templates already use.
- There is no cache of rendered pages or of resolved selections.

## Goals / Non-Goals

**Goals:**
- One place turns relative bounds into fixed ones, so the repositories and their contract stay as they are.
- Tests can set the current time.

**Non-Goals:**
- Relative date-times (hours, "now"): days are enough for the lists in view.
- Relative values in the public query, in `equals` or `in`.
- Comparing date-times by instant across time zones: values keep being compared as text, as today.

## Decisions

### Form: `{ "today": <days> }`

A bound is either a fixed value, as now, or an object with the single property `today`, a whole number of days (`{ "today": 0 }`, `{ "today": -30 }`).

- An object cannot be confused with a fixed value: a string such as `"today"` could be a real stored value, and `"today+7"` would need parsing and quoting rules.
- One property leaves room for later forms (for example `{ "now": … }`) without changing this one.

Alternative considered: a separate filter property (`fromToday: 0`). Rejected: it doubles the filter's ways of comparing and the rule "exactly one way" would need exceptions.

### Resolution in the selection resolver, before the store

The resolver replaces each relative bound by a fixed string before it calls the store, with a copy of the selection; the stored selection is untouched. The repositories see fixed bounds only, so the SQLite filter and the memory filter keep one behaviour and the repository contract tests stay valid.

The date of "today" is taken in the configured time zone (`Intl.DateTimeFormat` with `timeZone`, parts year, month, day), plus the days, as `YYYY-MM-DD`. The resolver takes a clock (a function returning the current `Date`) with `() => new Date()` as default, so tests can fix the time.

### Day boundaries as text

- `from` resolves to `YYYY-MM-DD`. Dates and date-times of that day or later compare greater or equal (a date-time `YYYY-MM-DDT…` starts with the date).
- `to` resolves to `YYYY-MM-DD~`. `~` (U+007E) sorts after every character a date or date-time continues with (`T`, digits, `+`, `-`, `:`, `Z`), so every value of that day compares less, and the next day greater. This holds for code point order in JavaScript and for SQLite's binary text comparison.

Alternative considered: resolving `to` to the next day with an exclusive bound. Rejected: range bounds are inclusive everywhere else, and an exclusive bound would be a second kind of range.

Numbers and booleans already fail a string bound in both repositories (different JSON types), which gives the required behaviour for non-date values without new code.

### Validation

The selection schema allows `{ today: integer }` (additional properties not allowed) for `from` and `to` only. `checkSelection` keeps its rule of exactly one way of comparing; a relative bound counts as a range bound.

## Risks / Trade-offs

- [A future cache of pages or selections serves yesterday's list] → The proposal states the constraint; a cache must expire at the end of the day in the server's time zone or not cover pages with relative bounds.
- [Date-times with other offsets compare by their written day, not by instant] → Same as fixed bounds today; sources should send dates or date-times in the site's time zone.
- [The day changes between the count and the rows of one resolution] → The resolver resolves the bounds once per selection, so both use the same day.

## Migration Plan

None: existing selections have fixed bounds and keep working. Sources start writing relative bounds when they need them.
