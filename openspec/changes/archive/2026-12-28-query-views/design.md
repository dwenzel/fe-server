## Context

A set renders pages for browsers. Some pages embed applications built for the CMS the content comes from, for example a media library that loads all entries of a few types once, then filters, searches and pages them in the browser. The application calls two JSON addresses that a template gives it, adds its own query parameters (for example `selection=301,304`, `siteId=1`, `archive=1`) and expects a fixed answer shape, for example:

```json
{
  "data": [
    { "id": 3931, "link": { "href": "/news/x/", "target": "_self" }, "title": "…", "teaser": "…",
      "type": { "id": 301, "name": "article" }, "categories": [17, 143], "sortDate": 1790761272,
      "publicationDate": "2026-09-30T11:41:12Z",
      "teaserImage": [{ "alt": "…", "variants": { "default": { "sourceS": { "src": "/files/…", "width": 320, "height": 180 } } } }] }
  ],
  "numFound": 355,
  "settings": { "imageFallbacks": { "article": { "imageUri": "/files/…", "width": 320, "height": 180 } } }
}
```

Today such calls go through the endpoint proxy to the CMS. The server already has:
- selections (pick, type, filter, order, limit, offset, below, locale) and their resolution;
- the public query, which builds a selection from query parameters but answers in its own shape, with at most 100 entries;
- selection bindings in type definitions (`key`, `as`, `entryBase`, `entryData`), which shape entries for templates;
- shared documents per locale;
- the page cache, which keeps answers with tags and clears them on content writes.

## Goals / Non-Goals

**Goals:**
- A set can serve such an application from published content, in the application's shape, without a program of its own.
- The application's own query parameters keep working.
- Reuse selections, bindings, shared documents and the page cache. No second query language.
- Declarations are checked when the set is activated.

**Non-Goals:**
- Arbitrary computation per entry (conditions, arithmetic, formatting) and constants per type. Values in the application's form, including values that are the same for every entry of a type, are published with the content.
- Full text search through views.
- Server plugins with code (a separate topic).

## Decisions

### 1. Declared in the manifest, served at `/views/<name>`

Views are declared under `views` in the set manifest, next to `menus` and `shared`. Each is served at `GET /views/<name>`, public, read-only, with `Content-Type: application/json`. The name has the form of an endpoint name (`[a-z0-9]+(-[a-z0-9]+)*`).

A separate top-level path keeps views apart from the versioned API (`/api/v1/...`), whose shapes the server owns, and from page paths. It mirrors `/endpoints/<name>`: a template can switch an application from the proxy to a view by changing one address.

*Alternative:* an option on the public query (`/api/v1/query/pages?view=media`). Rejected: the query's parameters would mix with the application's, and the API reference would have to describe shapes that the set owns.

### 2. A view is a selection, parameters, a shape and a wrapper

```yaml
views:
  media:
    selection:
      pick: pages
      type: [article, press-release, project, publication]
      order: [{ property: sortDate, direction: desc }]
      limit: 1000
    parameters:
      selection:
        to: type
        list: true
        values: { "301": article, "304": press-release, "302": project, "303": publication }
      archive:
        to: filter
        property: archived
        values: { "1": true }
      siteId: { ignore: true }
    entries:
      entryBase: data.mediaEntry
      entryData: { link.href: path }
    answer:
      entries: data
      total: numFound
      shared: { settings: mediaLibrary.settings }
```

- `selection` uses the format of selections in content, so its checks and its resolution are reused unchanged; relative dates work as in content.
- `parameters` lists every query parameter the view accepts. Each binds to one part of the selection:
  - `to: type` replaces the selection's types; `list: true` splits a comma-separated value;
  - `to: filter` adds a filter (`equals`, or `in` with `list: true`) on `property`;
  - `to: limit`, `to: offset` set paging;
  - `to: locale` sets the locale of the pages;
  - `ignore: true` accepts and drops the parameter (for example a site number that has one value here).
  - `values` maps the application's values to the server's; a value outside the map is answered with 400. Without `values` the value is passed as it is, with the checks of the public query.
  - A parameter the view does not list is answered with 400, as in the public query. This keeps typing errors visible and the cache keys finite.
- `entries` takes the options of selection bindings (`entryBase`, `entryData`) with the same paths and rules, so the documentation and the code are shared.
- `answer` builds the wrapper: `entries` names the key of the list (default `entries`); `total` optionally the key of the total number of matches; `values` fixed values; `shared` keys filled from a shared document in the view's locale, by `<document>.<path>`. A missing shared document or path leaves the key out.

*Alternative:* render the answer with a Handlebars template. Rejected: producing valid JSON with text templates is fragile (escaping, commas), and checks at activation could not see the shape.

### 3. A view without entries: shared documents as answers

An application's second address often returns definitions, for example filter groups with labels. These rarely change and are published once by the source. A view may therefore omit `selection` and answer from `shared` and `values` alone:

```yaml
  media-filters:
    parameters: { siteId: { ignore: true }, "selection[types]": { ignore: true } }
    answer:
      shared: { filters: mediaLibrary.filters }
```

### 4. Locale

Pages are picked in one locale: the `locale` parameter if the view binds one, otherwise the view's `locale`, otherwise the first locale of the setting `LOCALES`; without `LOCALES`, pages of every locale and the shared documents without locale. Shared documents are read in the same locale. A template gives each language its own address, for example `/views/media?locale=en-US`. Many applications add their parameters to an address that already has a query string, but not all do; for those, the set declares one view per language (`media`, `media-en`) with a fixed `locale`.

### 5. Limits

A view's `limit` may exceed the public query's maximum of 100, up to the server's maximum number of items per view answer, the setting `VIEW_MAX_ITEMS` (default 2000). A set whose view states a higher `limit` is not activated; a view without `limit` answers at most that many items. Like the other settings it is an environment variable, so an installation can lower or raise it without changing the set. `total` still counts all matches. Entries are shaped from the stored data without the pages' slots, so even 1,000 entries stay in the size of the answers the endpoint proxy keeps today (a few hundred kilobytes).

### 6. Caching

View answers go through the page cache, keyed by view name and the normalised query string (parameters sorted). Their tags are those of the selection (the types picked) and of the shared documents read, so every write that could change the answer clears it, as for pages that show selections. With the page cache off, views are resolved per request.

### 7. Checks at activation

Activation fails, naming the view and option, when:
- the name has the wrong form, or two views share it;
- the selection does not pass the checks of selections, or names an undefined type;
- a parameter binds to an unknown part, maps to a type that is not defined, or two parameters set the same part;
- `entries` breaks the rules of selection bindings;
- `answer` keys collide, or a `shared` path does not start with a shared document of the set.

## Risks / Trade-offs

- [Applications whose answers need values that shaping cannot express] → Mitigation: the source publishes those values in the application's form, as it does for templates; the design note in the docs says so. If many sets need more, a later change can add specific operations.
- [Large answers] → Mitigation: per-view limits, the setting `VIEW_MAX_ITEMS`, the page cache and compression.
- [The set now defines part of the public HTTP surface] → Mitigation: views are read-only, declared, checked at activation and serve only published data; they cannot reach unpublished content, the backend API or other hosts.
- [Cache entries per parameter combination] → Mitigation: only declared parameters are accepted, so the number of keys is bounded by the declarations and their value maps.

## Migration Plan

Optional for sets. A set switches an application by changing the address in its template from `/endpoints/<name>` to `/views/<name>`, once the source publishes the needed values. The endpoint and, where no application reads CMS files any more, `FILE_REDIRECTS` can then be removed from the installation's settings. Rollback: change the address back.

## Decisions taken in review

- Values that are constant per type, such as a type number of the source, are published by the source with the content. The entry shape has no per-type constants.
- The maximum number of items of a view answer is a setting, `VIEW_MAX_ITEMS`, default 2000.
