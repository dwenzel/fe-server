# Design

## Context

How selections work today:
- `SelectionResolver` (`src/services/content/selections.js`) resolves a selection with no knowledge of where it is delivered. `ContentDelivery` calls it for the data of a page and of each item in the page's tree.
- `selectPages` in both repositories filters by the type list derived from one type and by `below`.
- Locales:
  - A page stores its own `locale`, in canonical spelling.
  - The effective locale is inherited from the nearest ancestor (`PagesMiddleware.effectiveLocale`).
  - The page handed to the document renderer carries its effective locale.
- The SQLite `pages` table has columns for id, parent, slug, root flag and type. The locale is only inside the JSON document.
- Handlebars helpers are a fixed map (`src/services/templates/handlebars-helpers.js`), registered by the set renderer. Sets cannot add helpers.

## Goals / Non-Goals

**Goals:**
- A teaser list as in dena can be expressed with one selection and rendered with the dena patterns, without code in the set.
- `total` stays correct under the new rules, so templates can show counts and paging.

**Non-Goals:**
- Several starting points per selection (`below` stays a single page), and limiting to direct children. Only 1 of 189 dena lists uses a starting point.
- Range formatting by locale conventions (Intl `formatRange`): templates compose ranges, as the user decided.
- Helpers for Pug sets.
- Category trees: a category filter matches the values sent; the publisher decides which categories a page carries.

## Decisions

### 1. The holding page travels with the delivery

`ContentDelivery.page()` starts the item tree with a holder: `{ id, locale }` of the page, where locale is its effective locale. `slots()` and `item()` pass it down, and `selected()` hands it to `SelectionResolver.resolve(selection, holder)`. `item()` called on its own (an item delivered by id) has no holder.

- Alternative: let templates drop the holding page from the entries. Rejected: the limit and the total would be wrong (a list of three would show two), and every set would have to repeat it.

### 2. Exclusion and locale in the repository query

`selectPages(selection, types, plainKinds, { exclude, locale })`:
- `exclude` adds `id <> ?`.
- `locale` restricts the candidates to the branches of that effective locale.

Both act before counting and limiting, so `total`, `limit` and `offset` stay exact.

For the locale, SQLite gets a virtual generated column, `locale TEXT GENERATED ALWAYS AS (json_extract(doc, '$.locale')) VIRTUAL`, with an index. It is added on open when missing, so existing databases need no data migration. The candidates are the pages reached by a recursive query:
1. start at pages whose own locale is the wanted one;
2. descend to children without a locale of their own.

That is exactly the set of pages whose effective locale is the wanted one. The cost grows with the size of that language branch, not with the whole site. The memory repository walks its parent links the same way.

- Alternative: filter by effective locale after the query. Rejected: it breaks limit and total.
- Alternative: store the effective locale per page on write. Rejected for now: a locale change on an ancestor would have to rewrite its whole subtree. The generated column needs no maintenance.

### 3. Several types: `type` may be a list

The selection schema accepts `type` as a string or as a non-empty list of unique strings. `typesOf` takes the union of each type with its derived types. `checkSelection` names every undefined type. `plainKindsOf` already works over a list of types.

The query API accepts `type=article,event`. A single type keeps its current form, so stored selections stay valid.

- Alternative: a common base type for the kinds, plus a filter on the type. Rejected: filters act on data, not on the type, and the user chose type lists.

### 4. `formatDate` with ICU patterns, implemented in the server

Usage: `{{formatDate value pattern}}`, with `locale=` as an optional hash argument.

**Locale:** the renderer puts the page's effective locale into the Handlebars data frame (`@locale`, next to `@shared`), so partials at any depth see it. Without a page locale, the server's default locale applies (`en`).

**Supported pattern letters:** `y yy yyyy`, `M MM MMM MMMM`, `L`-forms as `M`, `d dd`, `E EEE EEEE`, `H HH h hh m mm s ss a`. Quoted literals use `'...'`, and `''` gives a quote.
- Names (months, weekdays, day period) come from `Intl.DateTimeFormat(locale).formatToParts`.
- Numbers are formatted directly.
- An unsupported letter renders as itself and is logged once per pattern.

**Values:**
- `YYYY-MM-DD` is a calendar day, formatted without a time zone shift.
- A date-time with offset or `Z` is converted to the configured time zone: `TIME_ZONE`, default `UTC`, validated at start with Intl.
- Anything else renders as an empty string.

- Alternative: a library (date-fns, Luxon). Rejected: their token sets differ from ICU in detail (`D`, `Y`, Luxon's own letters), each locale must be imported separately, and the subset dena needs is small.
- Alternative: named formats only (Intl `dateStyle`). Rejected by the user: dena uses many different formats for the same date.

### 5. `sameDate a b unit`

Usage: `{{#if (sameDate from to "month")}}`. The unit is `year`, `month` or `day`, and each includes the coarser units, so `month` means the same year and month. The comparison is in the configured time zone. An invalid value answers false.

### 6. `truncate text length suffix`

With a string suffix:
- if the text is longer than `length`, the result is the text up to the last whitespace within `length`, trimmed, plus the suffix;
- if there is no whitespace, it is cut at `length`.

Without a suffix the current behaviour stays.

## Risks / Trade-offs

- **[Breaking: the holding page is no longer picked]** A set that relied on it changes output. → No known use; the scenario is rewritten, and the README and changelog mention it.
- **[Locale query on large sites]** The recursive query runs per list on every delivery. → It touches only one language branch, uses the parent and locale indexes, and is measured with the 20,000-page benchmark before the change is finished.
- **[Pattern subset]** A pattern letter outside the subset renders literally. → Documented, logged; the subset can grow without a contract change.
- **[Time zone per server]** All date-times of a server are shown in one zone. → Fits one site per server; a per-site setting can follow.

## Measurement

`bench/selections.mjs`, SQLite, a site with two language branches. The selection is a dena teaser list: pages of the types article and event in two categories, newest first, six entries. In ms per selection:

| Pages | plain (no holder) | holder (excluded, locale) | holder, below a section | total counted |
|---|---|---|---|---|
| 1,000 | 37.8 | 74.9 | 50.4 | 88 |
| 5,000 | 190.1 | 355.9 | 296.0 | 389 |
| 20,000 | 758.1 | 1,088.8 | 793.2 | 1,111 |

The target of task 4.2 is missed: at 20,000 pages one list costs more than the nine menus on a warm cache (201.5 ms). Breakdown at 20,000 pages:
- **List filter:** the filter on a list property (`categories`) reads the JSON of every candidate with `json_each`, about 300 ms. This was the case before this change.
- **Several types:** ordering over two types cannot use the index on (type, property), about 185 ms. One type orders through the index in 0.1 ms; ordering per type and merging was measured at 0.3 ms.
- **Locale:** the recursive query reads the virtual `locale` column, which parses the JSON of each page in the branch, about 240 ms on its own. Within the full query it costs more.

The user decided to finish this change with correct results as they are, and to address the speed in a separate change: ordering per type, a stored column for the page's own locale, and an index table for the values of list properties. On the test server's 1,715 pages a list costs about 40 to 100 ms.

## Migration Plan

- On open, the SQLite repository adds the generated column and its index if they are missing. Rollback leaves an unused virtual column, which is harmless.
- Template sets need no change unless they relied on the holding page being picked.
- The fe-server-dena set gets its list type and patterns in a separate change there.
