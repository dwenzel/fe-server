# Views

A view is a JSON answer that the template set declares and the server builds from published content. Browser applications of the frontend, such as a filterable media library or a job list, load their data from a view at `/views/<name>` instead of from an interface of the CMS. The server answers from its own content, so the application keeps working when the CMS is slow or down, and its answer is kept in the [page cache](/operators/page-cache).

A view does what a [selection](/templates/selections) in a type definition does for a template, for a script in the browser:

- a selection picks the entries;
- the application's own query parameters set parts of the selection;
- each entry is shaped like the entries of a selection binding;
- the entries are wrapped in the object the application expects, with fixed values and parts of shared documents.

## Declaration

Views are declared in the manifest under `views`, by name. A name consists of lower case letters and digits, separated by single hyphens.

```yaml
shared: [library]
views:
  news:
    selection:
      pick: items
      type: [news, news-press]
      order:
        - property: date
          direction: desc
      limit: 500
    parameters:
      kind:
        to: type
        list: true
        values:
          "1": news
          "2": news-press
      category:
        to: filter
        property: category
        list: true
      start:
        to: offset
      rows:
        to: limit
      siteId:
        ignore: true
    entries:
      entryBase: data
      entryData:
        id: id
        kind: type
    answer:
      entries: data
      total: numFound
      shared:
        settings: library.settings
```

A request for `/views/news?kind=2&rows=10` answers:

```json
{
  "data": [
    { "date": "2026-03-01", "category": "energy", "text": "…", "id": "6f1c…", "kind": "news-press" }
  ],
  "numFound": 1,
  "settings": { "pageSize": 10 }
}
```

A view has these options, all optional:

| Option | Meaning |
|---|---|
| `selection` | The [selection](/templates/selections) that picks the entries: `pick`, `type`, `ids`, `filter`, `order`, `limit`, `offset`, `below`. Without it, the view answers with fixed values and shared parts only |
| `locale` | The locale of the view, see [Locale](#locale) |
| `parameters` | The query parameters the view accepts, see [Parameters](#parameters) |
| `entries` | How each entry is shaped: `entryBase` and `entryData`, see [Shape of the entries](#shape-of-the-entries) |
| `answer` | The object around the entries, see [The answer](#the-answer) |

## Parameters

A view accepts exactly the query parameters it declares. Each one sets one part of the selection:

| `to` | Sets | Options |
|---|---|---|
| `type` | the types to pick, replacing those of the selection | `list`, `values` |
| `filter` | a filter on `property`, added to those of the selection: `equals`, `in` with `list`, or a condition from `values` | `property` (required), `list`, `values`, `absent` |
| `limit` | the number of entries, a whole number up to `VIEW_MAX_ITEMS` | |
| `offset` | the number of entries skipped | |
| `locale` | the locale of the pages and shared documents | `values` |
| `path` | nothing in the selection; fills placeholders of [shared parts](#shared-parts-chosen-by-a-parameter) | |

- `list: true` takes several values separated by commas, such as `kind=1,2`.
- `values` maps the values the application sends to values of the server: numbers of a CMS to type names, `"1"` to `true`, a language code to a locale. A value outside the map is refused.
- Without `values`, a filter value is compared as text with text and as a number with numbers, as in the [public query](/reference/api).
- `ignore: true` accepts a parameter and does nothing with it, for parameters the application always sends, such as a site id.

### Conditions

For a filter, `values` may map a value to a condition instead of a plain value: an object with exactly one of `equals` or `in`, or a range with `from` and/or `to`, as in the filters of [selections](/templates/types). A bound may be relative to the day of delivery: `{ today: 0 }` is today, `{ today: -1 }` yesterday. `absent` is the plain value or condition used when the request does not give the parameter; a given parameter replaces it.

```yaml
parameters:
  archive:
    to: filter
    property: archiveDate
    values:
      "1": { to: { today: -1 } }       # archive=1: archive date before today
    absent: { from: { today: 0 } }     # otherwise: archive date today or later
```

An entry without the property matches no condition. If entries without a date should count as current, the source publishes a date far in the future for them. A parameter with `list` cannot map to conditions.

Days are taken in the time zone of the server (`TZ`). Answers expire in the page cache at midnight at the latest, so a condition relative to the day is evaluated again on the new day.

A parameter the view does not declare, a value outside a map, a parameter given twice, or a malformed number or locale answers 400 with the parameter named:

```json
{ "error": "Invalid view request", "violations": [{ "location": "kind", "message": "kind does not accept \"9\"" }] }
```

Two parameters may not set the same part, and a view without a selection can bind only the locale.

## Shape of the entries

Without `entries`, each entry has the shape of the [public query](/reference/api): `id`, `type`, `data`, `metadata` and `path` for pages; `id`, `type`, `data` and `slots` for items.

With `entries`, an entry is shaped by the rules of [selection bindings](/templates/types#shaping-selections): it starts from a copy of the object at `entryBase` (`data` or below), and each key of `entryData` is set from its path (`id`, `type`, `path`, or `data` or `metadata` and below). A key with dots, such as `link.href`, sets a nested value. A value the entry lacks is left out.

When the application expects values the content does not have, such as the numbers of categories in a CMS, the source publishes them with the content, for example in `data.mediaEntry`, and the view takes that object as `entryBase`. Views do not add constants per type: the source publishes them.

## The answer

The answer is an object:

| Option of `answer` | Key in the answer |
|---|---|
| `entries` | the key of the entries; default `entries` |
| `total` | the key of the number of all matches, before limit and offset; left out by default |
| `values` | fixed values, copied into the answer as they are |
| `shared` | keys filled from a [shared document](/templates/shared-data): `<document>` or `<document>.<path>`. The document must be listed under `shared` in the manifest. A missing document or path leaves the key out |

The keys of an answer must be different and contain no dots.

A view without a selection, for definitions such as the filters of an application:

```yaml
views:
  news-filters:
    parameters:
      locale:
        to: locale
    answer:
      values:
        version: 1
      shared:
        filters: library.filters
```

### Shared parts chosen by a parameter

A shared part may be given as `path` and `fallback`. Placeholders `{<parameter>}` in `path` stand for whole property names and take the value the request gives, before any value map:

```yaml
views:
  news-filters:
    parameters:
      siteId:
        to: path
    answer:
      shared:
        filters:
          path: library.sites.{siteId}.filters
          fallback: library.filters
```

`/views/news-filters?siteId=5` reads `sites.5.filters` of the shared document `library`. If the request gives no `siteId`, or the document has no such path, the part is read from `fallback`; if that is missing too, the key is left out. A value other than letters, digits, `-` and `_` answers 400 naming the parameter.

A placeholder may use any declared parameter that is not ignored: `to: path` for one that only chooses a shared part, or one that also sets a filter. The document is named without a placeholder, and the fallback has none.

## Locale

A view picks pages and reads shared documents in one locale: the value of a parameter bound to the locale, else the view's `locale`, else the first locale in `LOCALES`. Without `LOCALES` and without a locale of the view, pages of every locale are picked and the shared documents without locale are read.

For each name, the document of the locale is read, else the one without locale. Items have no locale.

Many applications add their parameters to the address they are given, so a template can pass a locale with it:

```handlebars
<div data-items-url="/views/news?locale={{@locale}}"></div>
```

An application that does not keep a query string of the given address needs one view per language, each with a fixed `locale`, such as `news` and `news-en`.

## Limits

A view may pick more entries than the public query, up to the setting `VIEW_MAX_ITEMS` (default 2000). A set whose view has a higher `limit` is not activated. A view without a limit answers at most `VIEW_MAX_ITEMS` entries, and a `limit` parameter cannot ask for more.

## Caching

View answers are kept in the [page cache](/operators/page-cache), per view and query string; the order of the parameters does not matter. A write of content of a picked type, or of a shared document the view read, removes the answer. Refused requests are not kept.

A view may say how long browsers may keep its answers, in seconds from `0` to `31536000`:

```yaml
views:
  news-filters:
    cache:
      maxAge: 300
```

Its answers are then sent with `Cache-Control: public, max-age=300`. A browser that holds an answer uses it until the lifetime ends, also after new content was published. Without `cache`, the operator's default applies, which is `no-cache` unless configured; see [Caching in browsers](/operators/client-caching).

## Requests

`GET /views/<name>` and `HEAD` are public and need no key. A name the set does not declare answers 404, other methods answer 405. All paths under `/views/` belong to views: pages below a top-level page with the slug `views` are not reachable. Views are served from the server itself, so the Content Security Policy needs no other host in `connect-src`.

## Validation

A set with views is activated only if every view is valid; each problem names the view and the option:

- the name and every option are known and well-formed;
- the selection is valid and its types are defined; so is every type a value map names;
- `limit` is not above `VIEW_MAX_ITEMS`;
- the entry options follow the rules of selection bindings;
- the answer keys are unique, and the shared documents are listed under `shared`;
- conditions and `absent` belong to filters, conditions are valid filters of the selection and not combined with `list`;
- placeholders name declared parameters that are not ignored, and fallbacks have no placeholders.

## From an endpoint to a view

A set that proxies an interface of the CMS through an [endpoint](/operators/endpoints) can move to a view:

1. Find out what the application sends and expects: its query parameters, the wrapper and the shape of one entry.
2. Let the source publish what the content lacks in that shape, such as numbers of categories, in the data of the pages or items, and the definitions the application loads, such as filters and settings, as a shared document per language.
3. Declare the view: the selection of the types, the parameters with their value maps, `entryBase` on the published object, and the wrapper.
4. Point the application to `/views/<name>` in the template, and compare both answers for a few requests.
5. Remove the endpoint from `ENDPOINTS` once no template uses it.
