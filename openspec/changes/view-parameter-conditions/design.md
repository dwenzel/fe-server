## Context

Views (`openspec/specs/query-views/spec.md`) turn a request's query parameters into a selection and wrap the entries with fixed values and parts of shared documents. A parameter bound to a filter adds `{ property, equals }` (or `in` with `list`), and only when the request gives it. Shared parts have one fixed path each.

A media library application, the first one to be moved to views, sends:

- `selection=<type numbers>`, which a value map already handles;
- `siteId=<number>`: entries of that site (a filter on a published list of sites, which fits), and settings and filter labels of that site;
- `archive=1`: entries whose archive date has passed; without it, entries whose archive date is today or later.

It reads the settings on every request and needs a general fallback when no site is named or the site has none. It filters, orders and pages in the browser, so it sends no limit or offset.

## Goals / Non-Goals

**Goals:**
- Conditions relative to the day of delivery, chosen by a parameter's value, and a condition for an absent parameter.
- Shared parts whose path depends on a parameter, with a fallback.
- Same checks at activation as for the rest of views: every problem names view and option.

**Non-Goals:**
- An order chosen by a parameter. A set uses a second view with the other order; the template that embeds the application knows which one it needs.
- Conditions combining several properties, or OR across filters.
- Treating a missing property as a value. An entry without the filtered property matches no condition, as in selections; the source publishes a value for every entry (for example a far future date for "never archived").

## Decisions

### 1. Conditions in value maps of filter parameters

A value in the value map of a parameter bound to a filter is either a plain value (text, number, boolean: `equals`, unchanged) or an object in the form of a selection filter without `property`: exactly one of `equals`, `in`, or a range with `from` and/or `to`. Range bounds may be `{ today: <days> }`. The condition is added to the selection's filters with the parameter's property, so the existing evaluation (including the replacement of day-relative bounds in the server's time zone) applies unchanged.

```yaml
parameters:
  archive:
    to: filter
    property: archiveDate
    values: { "1": { to: { today: -1 } } }
    absent: { from: { today: 0 } }
```

`list: true` together with condition values is refused at activation: several conditions on one property would need OR, which filters do not have. Conditions apply only to filters; a type, locale, limit or offset parameter with an object value is refused.

Alternatives considered: a published boolean "archived" (stale once the date passes, needs a republish every day); a fixed condition in the view plus a second view for archived entries (the application uses one address and adds the parameter itself).

### 2. `absent`

A parameter bound to a filter may declare `absent`: a plain value or condition, as in the value map. It applies when the request does not give the parameter. A given parameter replaces it; it never adds to it. Without `absent`, an absent parameter changes nothing, as before.

### 3. Placeholders in shared paths, with a fallback

A shared part is either a path (as now) or `{ path, fallback }`. `path` may contain placeholders `{<parameter>}` for whole property names, e.g. `mediaLibrary.sites.{siteId}.settings`. A placeholder takes the raw value of the request (before any value map), so the source can key its shared document by the numbers the application uses.

The part is read from `path` when every placeholder's parameter is given and the document and path exist; otherwise from `fallback`; otherwise its key is left out. The fallback has no placeholders. Both read the shared document in the view's locale, falling back to the one without locale, as now.

A placeholder value must be a plain name (letters, digits, `-`, `_`); anything else, such as dots or `__proto__`-like paths, is answered with 400 naming the parameter. This keeps the lookup inside the named object.

Placeholders take values only from declared parameters that are not ignored. A parameter that only fills placeholders is declared with `to: path`; one bound to a filter (such as `siteId`) can fill placeholders as well. An ignored parameter keeps its meaning: the answer is the same as without it.

### 4. Caching

Unchanged. Answers are kept per normalised query string; the shared documents read (path and fallback) are recorded as tags, so a write of either clears the answer. Entries expire at midnight at the latest, so a day-relative condition is evaluated again on the new day.

### 5. Checks at activation

- condition objects: only for `to: filter`, not with `list`, exactly one way of comparing, bounds as in selections (validated with the selection filter schema);
- `absent`: only for `to: filter`, same forms as a value;
- `to: path`: no `property`, `list` or `values`;
- placeholders: whole property names, of declared parameters that are not ignored;
- fallback: a path without placeholders in a shared document of the set.

## Risks / Trade-offs

- [The source must publish a value for every entry the condition should match] → documented; a missing value never matches, as in selections.
- [Day granularity instead of the moment] → the source system compared with the current time; at day granularity an entry changes sides at midnight instead of at its exact time, which is acceptable for archive dates.
- [More forms in the manifest] → all optional; existing views are unchanged.

## Migration Plan

No migration. Existing views keep their meaning. Sets that use the new options need a server release that contains this change.
