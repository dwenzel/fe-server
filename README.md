# Frontend Server

[![Test](https://github.com/dwenzel/fe-server/actions/workflows/test.yml/badge.svg)](https://github.com/dwenzel/fe-server/actions/workflows/test.yml)
[![Matrix Testing](https://github.com/dwenzel/fe-server/actions/workflows/test-matrix.yml/badge.svg)](https://github.com/dwenzel/fe-server/actions/workflows/test-matrix.yml)
[![Docker Testing](https://github.com/dwenzel/fe-server/actions/workflows/docker-test.yml/badge.svg)](https://github.com/dwenzel/fe-server/actions/workflows/docker-test.yml)
[![Coverage](https://img.shields.io/badge/coverage-70%25-yellowgreen.svg)](https://github.com/dwenzel/fe-server/actions/workflows/test.yml)
[![Node.js Version](https://img.shields.io/badge/node-%5E22.13%20%7C%7C%20%3E%3D24-brightgreen.svg)](https://nodejs.org)
[![License](https://img.shields.io/badge/license-Unlicense-blue.svg)](LICENSE)

An Express.js-based Frontend Server API to manage pages and items, with support for hierarchical routing and multiple template engines.

## API Overview

The API provides endpoints to manage pages and items with the following operations:
- Create, update, and delete pages
- Create, update, and delete items
- Items can be associated with pages or with other items

## Technologies

- Node.js
- Express.js v5 (beta)
- Jest for testing
- Docker for containerization

## Getting Started

See [CONTRIBUTING.md](CONTRIBUTING.md) for the branching model, commit messages and releases.

### Prerequisites

- Node.js >= 20.0.0
- npm >= 9.0.0
- Docker and Docker Compose (optional, for containerized deployment)

### Installation

1. Clone the repository:
   ```
   git clone https://github.com/dwenzel/fe-server.git
   cd fe-server
   ```

2. Install dependencies:
   ```
   make install
   ```
   
   Or manually:
   ```
   npm install
   ```

### Running the API

#### Development Mode (with auto-reload)

```
make dev
```

Or:

```
npm run dev
```

#### Production Mode

```
make start
```

Or:

```
npm start
```

### Configuration

Environment variables:

| Variable | Default | Purpose |
|---|---|---|
| `PORT`, `HOST` | `8080`, `0.0.0.0` | Address the server listens on |
| `BODY_LIMIT` | `10mb` | Largest request body; a larger one is answered with 413 |
| `TARGET_NAME` | none | Name of the target this server serves, reported on `/api/v1/version`; a write stating another target is refused |
| `API_KEY` | `test-api-key` | Key expected in the `X-Api-Key` header of the authenticated API |
| `CONTENT_DATABASE` | `data/content.sqlite` | SQLite database file holding the content of this target; `:memory:` keeps content only while the process runs |
| `TEMPLATE_SET` | `templates` | Directory of the template set, see [Template sets](#template-sets). The default set defines pages only; `examples/example-set` is the set the functional tests run with |
| `TEMPLATE_BUNDLE` | none | Directory of a frontend bundle the set is assembled with: its `templates/` and `static/` are added to those of `TEMPLATE_SET` |
| `LOCALES` | none | Comma-separated locales of the site, such as `de-DE,en-US` |
| `TIME_ZONE` | `UTC` | IANA time zone, such as `Europe/Berlin`, in which templates show date-times; an unknown name stops the server at start |
| `PAGE_CACHE` | `memory` | Page cache backend: `memory` or `off`, see [Page cache](#page-cache) |
| `PAGE_CACHE_LIFETIME` | `86400` | Seconds a page is kept at most; it ends at midnight in `TIME_ZONE` at the latest |
| `PAGE_CACHE_MAX_SIZE` | `256` | Megabytes of pages the memory backend keeps at most; the pages used least recently are dropped first |
| `ENDPOINTS` | none | Comma-separated `name=address` pairs, such as `jobs=https://cms.example.org/?type=100`; the server answers `/endpoints/<name>` with the JSON of the address, see [Endpoints of other systems](#endpoints-of-other-systems) |
| `ENDPOINT_CACHE_LIFETIME` | `300` | Seconds an endpoint answer is used without asking its source |
| `ENDPOINT_STALE_LIMIT` | `86400` | Seconds the last good answer is served while the source fails |
| `ENDPOINT_TIMEOUT` | `10` | Seconds to wait for a source |
| `ENDPOINT_MAX_SIZE` | `5` | Megabytes an endpoint answer may have |
| `FILES_DIRECTORY` | `files` next to `CONTENT_DATABASE` | Directory of the files sources upload, see [Images and other files](#images-and-other-files) |
| `FILE_MAX_SIZE` | `100` | Megabytes an uploaded file may have |
| `FILE_TYPES` | images, PDF, office documents, ZIP, audio, video | Comma-separated media types that may be uploaded, such as `image/jpeg,application/pdf`; SVG (`image/svg+xml`) is among the defaults |
| `FILE_RETENTION` | `7` | Days a file no document refers to is kept after its upload or after the last change of a document that referred to it |
| `FILE_REDIRECTS` | none | Provisional: comma-separated `prefix=base` pairs, such as `/fileadmin/=https://cms.example.org`; requests for files under a prefix are redirected to the file host, see [Images and other files](#images-and-other-files) |
| `LOG_LEVEL`, `LOG_FORMAT` | `info`, `json` | Logging |
| `TEST_RESET` | off | `true` lets the functional tests clear all content through the reset marker; set it only for a server the functional tests run against |

Content is kept across restarts in the database file. Requires Node.js 22.13 or later, for the built-in `node:sqlite` module.

### Page cache

The server keeps the pages it renders and answers later requests for the same path and format (HTML or JSON) from memory. Delivered content is the same as without the cache.

- **Kept:** GET and HEAD requests for page paths without a query string that are answered with status 200.
- **Not kept:** requests with a query string, other methods, 404 and other error pages, the API, items, lists and static files.
- **Cleared** as a whole after every write that can change a page: pages, independent items and shared documents, written one by one, in batches or by publishing, and a template set activation. A page rendered while such a write happens is not kept.
- **Expiry:** after `PAGE_CACHE_LIFETIME` seconds, and at the latest at midnight in `TIME_ZONE`, so lists relative to the day stay current.
- Page responses carry `X-Cache: HIT` or `MISS`. For load tests, compare both, or start the server with `PAGE_CACHE=off`.
- The memory backend belongs to one process and is cleared by writes to that process only. A deployment with several server processes behind one address sets `PAGE_CACHE=off` until a shared backend exists.

### Running with Docker

1. Build the Docker image:
   ```
   make docker-install
   ```

2. Start the containers:
   ```
   make start
   ```

## API Documentation

### Authenticated API

The backend API requires authentication using an API key provided in the `X-Api-Key` header.

#### Backend Pages Endpoints

- `POST /backend/pages` - Create a new page
- `PUT /backend/pages/{id}` - Update a page
- `DELETE /backend/pages/{id}` - Delete a page

#### Backend Items Endpoints

- `POST /backend/items` - Create a new item
- `PUT /backend/items/{id}` - Update an item
- `DELETE /backend/items/{id}` - Delete an item

### Public API

The frontend API provides public read-only access without authentication.

#### Frontend Pages Endpoints

- `GET /frontend/pages` - Get all pages
- `GET /frontend/pages/{id}` - Get a specific page

#### Frontend Items Endpoints

- `GET /frontend/items` - Get all items
- `GET /frontend/items/{id}` - Get a specific item

See the [OpenAPI specification](./spec/feServerAPI.yaml) for more details.

## Hierarchical Routing and Templates

The server supports hierarchical slug-based routing for pages, allowing pages to be accessed at paths that correspond to their position in the page hierarchy:

- `/` - Root page (with `isRoot: true`)
- `/about` - First-level page with slug "about"
- `/about/team` - Second-level page with slug "team" under the "about" page
- `/products/product-x` - Second-level page under the "products" section

## Template sets

A template set is what a frontend deploys to a server: templates, the type definitions of the content they render, static files and a manifest. The server renders with exactly one active set. It ships a minimal default set in `templates/` (the page type `default` with the slot `main`, no item types); `examples/example-set/` shows every feature and is the set the functional tests run with.

### Layout

```
my-set/
  template-set.json     manifest
  types/                one JSON file per type definition
  templates/            templates in the set's language, at any depth
  static/               files served under the public path
```

The manifest:

```json
{
  "name": "my-site",
  "version": "1.4.0",
  "language": "handlebars",
  "publicPath": "/assets",
  "styles": ["css/main.css"],
  "scripts": ["js/main.js"],
  "shell": "@document",
  "shared": []
}
```

A type definition names the template that renders its content and binds each slot to a key of the template's context, either as one string of markup or as a list with one entry per child. An entry holds the child's markup under `entryKey` (default `markup`); `entryData` adds values of the child under further keys, each named by a path: `id`, `type`, or `data` followed by property names. A value the child lacks is left out:

```json
{
  "name": "two-columns",
  "kind": "item",
  "slots": {
    "left": { "key": "columnLeft", "as": "list", "entryKey": "renderedContent", "entryData": { "label": "data.headline" } },
    "right": { "key": "columnRight", "as": "markup" }
  },
  "template": "@two-columns"
}
```

### Menus

The manifest may declare menus under `menus`. The server derives them from the page tree for each page it renders and passes each, under its name, to every template as shared data. A menu is a `tree` (the pages below its start, to a depth), a `breadcrumb` (the pages from its start down to the current page) or a `list` (see below):

```json
"menus": {
  "mainMenu": { "kind": "tree", "depth": 2, "maxEntries": 5, "entries": "pages", "fields": { "path": "link" } },
  "sectionMenu": { "kind": "tree", "start": "section", "entryData": { "subtitle": "data.subtitle" } },
  "breadcrumb": { "kind": "breadcrumb", "start": "section", "fromLevel": 1 }
}
```

- `start` (tree and breadcrumb): `root` (default), `section` (the nearest page at or above the current one whose navigation has `section: true`, else the root) or the path of a page, such as `/about`.
- `depth` (tree, default 1), `maxEntries` (tree, first level only), `fromLevel` (breadcrumb: the level to begin at, the start page being level 0), `firstLevel` (the level number of the first entries, default 1).
- An entry has `title`, `path`, `level`, `active` (on the way to the current page), `current`, and in a tree `children`, a plain list. Flags that are false are left out. `entryData` adds values of the page, named by a path: `id`, `type`, or `data` or `metadata` followed by property names. `fields` renames fields on every level; `entries` wraps the first level in an object under that key.
- Pages appear by `navigation.position`, then in the order they were first stored. A page with `navigation.hidden` is left out of trees, together with the pages below it; a breadcrumb lists it. The title is `navigation.title`, else `metadata.title`, else `name`.
- An item rendered by its id gets trees without marks and empty breadcrumbs.

A page states how it appears in menus in its optional `navigation` object: `title` (the title in menus), `hidden`, `position` (order among its siblings), `section` (the page starts a section, such as a sub-site) and `menus` (menu lists, see below).

Menus a source composes by its own rules, such as a footer or meta menu of chosen pages, are published as menu lists on a page and shown by a menu of the kind `list`:

```json
"navigation": { "menus": { "footer": [
  { "page": "3f1c…" },
  { "page": "9a07…", "title": "Press", "values": { "isSignLanguage": true } },
  { "url": "https://example.org/press", "title": "Press room" }
] } }
```

```json
"menuFooter": { "kind": "list", "list": "footer", "entries": "pages", "fields": { "path": "link" } }
```

- A list menu shows the list (named by `list`, else by the menu's name) of the nearest page at or above the current page: a list on the root applies to the whole site, a list on a section page or the root of a language branch below it. An empty list is an empty menu. An item rendered by its id gets the root's list.
- A page reference gets the page's title (the entry's own `title` wins), its path, `active` and `current`; hidden pages are listed. A reference to a page that is not stored or cannot be reached is left out. A link gets its `title`, the address as `path`, and `external: true`. `values` are added as they are.
- `maxEntries`, `entries`, `fields` and `entryData` apply as for a tree.
- A menu that wraps its entries (`entries`) and has none is `null`, so that `{{#if menu}}` draws nothing; an unwrapped menu without entries is an empty list.

### Batches

A source publishes and removes many pages and items in one request:

```
curl -X POST -H 'X-Api-Key: <key>' -H 'Content-Type: application/json' http://localhost:8080/api/v1/backend/batch -d '{
  "entries": [
    { "action": "publish", "page": { "id": "…", "parent": "…", "slug": "news", "name": "News" } },
    { "action": "publish", "item": { "id": "…", "type": "text", "data": { "text": "…" } } },
    { "action": "remove", "page": "<id>" },
    { "action": "remove", "item": "<id>" }
  ]
}'
```

- Each entry is validated and applied like the single request for it; a rejected entry does not stop the others. The answer lists every entry in the order sent, with `created`, `replaced`, `removed` or `rejected` and, for a rejected one, the status, error and violations of the single request.
- Within a batch, items are applied before the content that refers to them, parent pages before their children, and removed child pages before their parents, so a branch can be published or removed in one batch in any order. The child of a rejected parent is rejected as well.
- A source that splits a large publication into several batches sends parent pages in the same or an earlier batch. The body size is limited by `BODY_LIMIT` (default `10mb`); a larger body is answered with 413 and nothing is applied.

### Target and publication status

A server serves one target, named by `TARGET_NAME` (e.g. `production`, `preview`). A source may state the target a write is meant for in the header `X-Target`. If the name differs from the server's, or the server has no name, the write is answered with 409 and nothing is applied; a batch is refused as a whole. A write without the header is processed.

Every publication of a page or independent item records its time and a fingerprint: the sha256 of its canonical form, with object keys sorted at every depth. The fingerprint is answered on publishing (also per entry of a batch) and stays the same for identical content. `GET /api/v1/backend/status` lists every stored page and independent item with both, so a source can find what is missing or outdated:

```json
{ "target": "production",
  "pages": [ { "id": "…", "publishedAt": "2026-12-20T10:00:00.000Z", "fingerprint": "sha256:3f2a…" } ],
  "items": [ { "id": "…", "publishedAt": "2026-12-20T10:00:00.000Z", "fingerprint": "sha256:9b1c…" } ] }
```

Content stored before the server recorded publications is listed with `null` for both.

### Images and other files

Published data refers to a file in one of two ways: by an **external address**, or as a **file uploaded** to the server.

**Uploaded files.** A source uploads the content of a file as it is, named by the SHA-256 of that content, and refers to it as `/files/<digest>/<name>`, a path string wherever an address goes, also inside rich text (`<a href="/files/<digest>/report.pdf">`), `srcset` or CSS `url(…)`. Templates receive the string unchanged. The path of an address on another host is not taken for a file of the server. The name is free: the digest alone selects the file, so the same file may appear under several names.

1. Ask which files are missing: `POST /api/v1/backend/files/missing` with `{ "digests": ["9f86…", …] }` answers `{ "missing": [ … ] }`.
2. Upload each missing file: `PUT /api/v1/backend/files/<digest>` with the content as body and its media type in `Content-Type`. The server checks the content against the digest and answers `201` for a new file, `200` for one it holds, `400` if the content does not match, `413` above `FILE_MAX_SIZE`, `415` for a media type not in `FILE_TYPES`. `HEAD` on the same path answers `200` or `404`.
3. Publish the documents. A page, item or shared document that refers to a file the server does not hold is refused with `400`, with a violation naming each missing file, so that a published page never shows a missing file.

The server delivers a file on `GET` and `HEAD /files/<digest>/<name>` with its stored media type, `ETag` and `Cache-Control: public, max-age=31536000, immutable`: its address changes with its content. SVG is delivered with a content security policy that blocks scripts. Files lie in `FILES_DIRECTORY`; the server records which document refers to which file. A file that no document refers to is removed after `FILE_RETENTION` days, counted from its upload or from the last change of a document that referred to it, at start and then once a day. A file uploaded ahead of its document is thus kept, and so is one that a document no longer uses, for a while.

**External addresses.** The server stores and delivers such an address as published; it neither fetches the file nor rewrites the address. Where the file is served from is the project's choice:

- the CMS itself, with the sizes it has already produced (the CMS stays in the delivery path for files);
- a dedicated asset server, e.g. one that serves a read-only copy or mount of the CMS's file storage;
- a content delivery network in front of either.

The type definitions of the set decide what an address may be and in which shape templates receive images. The example set's `news` type, for instance, accepts an `image` with `src`, `alt`, `width` and `height`, and refuses a `src` that is not absolute:

```json
{ "id": "…", "type": "news", "data": { "text": "…", "image": { "src": "https://assets.example.org/photo-800.jpg", "alt": "…", "width": 800, "height": 450 } } }
```

An absolute address keeps a page correct whichever host serves it. A path relative to the site (`/fileadmin/…`) only works if the same host serves the files, for example through a reverse proxy in front of the server.

**Provisional: file redirects.** Some paths reach the browser without passing through the publisher, for example in data a JavaScript app loads from an endpoint of the CMS. For these, the server can redirect file paths to the file host. `FILE_REDIRECTS=/fileadmin/=https://cms.example.org` answers a GET or HEAD request for `/fileadmin/a/photo.jpg?v=2` with `307` to `https://cms.example.org/fileadmin/a/photo.jpg?v=2`, which browsers may keep for five minutes. The server neither fetches nor checks the file.
- The set's static files and the API come first. A prefix that overlaps `/api/` or the public path of the set the server starts with stops it at start, as do a malformed prefix and a base address that is not an absolute `http` or `https` address.
- Other methods are not redirected; a path with a `.` or `..` segment answers 404.
- A prefix takes precedence over a page with the same path.
- Files in documents that pass through publishing can be uploaded instead; the redirects remain for data that does not, such as endpoint answers.

### Endpoints of other systems

Some content is a browser application that loads JSON from another system, for example a job list from the CMS. The server can fetch that data itself and serve it from its own host, so the other system needs no cross-origin settings and the page carries no address of it:

```
ENDPOINTS=jobs=https://cms.example.org/?type=100,job-filters=https://cms.example.org/?type=200
```

- `/endpoints/jobs?category=7` asks `https://cms.example.org/?type=100&category=7` and returns its JSON with its status. Content and mappings use the local address; each deployment sets where it points.
- **Kept answers:** an answer with status 200 is kept per endpoint and query string for `ENDPOINT_CACHE_LIFETIME` seconds. After that it is still returned while the source is asked once in the background; when the source fails, the last good answer is returned for up to `ENDPOINT_STALE_LIMIT` seconds. Without one, the server answers 502, or 504 if the source did not answer in time. `X-Cache` says `HIT`, `STALE` or `MISS`.
- **What is passed on:** only `Accept` and `Accept-Language`, no cookies or credentials. Redirects of the source are not followed. Only JSON answers (`application/json` or `…+json`) up to `ENDPOINT_MAX_SIZE` are returned.
- Only `Accept-Language` reaches the source, and it is not part of the kept answer's key: an endpoint whose answer depends on the language needs the language in its query. Endpoints that need a login are not supported.
- Names hold lowercase letters, digits and hyphens. While endpoints are configured, the path `/endpoints/` belongs to them: a top-level page with the slug `endpoints` is not reachable.
- Kept answers live in memory, within the size limit of `PAGE_CACHE_MAX_SIZE`. Page writes do not clear them.

### Email addresses

Sources publish email addresses as they are, for example `"email": "ada@example.org"`. To keep them away from address harvesters, a set can switch on protection in its manifest:

```json
"emailProtection": { "shift": 1, "at": "(at)", "lastDot": "." }
```

All keys are optional:
- `shift` is an integer from 1 to 9, default 1;
- `at` and `lastDot` replace `@` and the last dot where a link shows the address itself.

The server then delivers every `mailto:` link in the documents it renders with the set, including links in rich text, as:

```html
<a href="#" data-mailto-token="nbjmup+bebAfybnqmf/psh" data-mailto-vector="1">ada(at)example.org</a>
```

The token is the `mailto:` address with each character in the ranges `+` to `:`, `@` to `Z` and `a` to `z` moved forward by the shift, wrapping within its range.
- **Decryption script:** the set brings it among its `scripts`. It moves the characters back on a click. The example set's `js/example.js` has one, and TYPO3's frontend script reads the same attributes.
- **Plain data:** the JSON delivery and the public query keep the plain addresses.

### Selections

A type can declare a data property as a selection (`{ "$ref": "selection" }`). The content then holds a query, and the server delivers what it picks next to the data, under `selected.<property>` as `{ total, entries }`:

```json
"entries": {
  "pick": "pages",
  "type": ["article", "event"],
  "filter": [{ "property": "categories", "in": ["<category id>"] }],
  "order": [{ "property": "sortDate", "direction": "desc" }],
  "limit": 6,
  "below": "<page id>"
}
```

- `type` is one type or a list of types; each includes the types derived from it.
- A filter compares with `equals`, `in` or a range (`from`, `to`). A filter on a list property holds if one of its values matches.
- `below` (pages only) limits the pages to those below a page, at any depth.
- **A range bound may be relative to the day of delivery:** `{ "today": 0 }` is today, `{ "today": -30 }` thirty days ago. The server keeps the bound as given and resolves it each time it delivers the content, to the date in its time zone (`TIME_ZONE`, default UTC), so a list of upcoming events stays current without publishing again:

  ```json
  "entries": { "pick": "pages", "type": "event", "filter": [{ "property": "startDate", "from": { "today": 0 } }], "order": [{ "property": "startDate" }], "limit": 4 }
  ```

  A relative `from` admits dates and date-times of that day and later, a relative `to` those of that day and earlier; numbers and booleans never match. Relative dates are allowed only as `from` and `to`, with a whole number of days, and not in the public query. The [page cache](#page-cache) keeps no page past midnight, so such lists change with the day.
- **A selection of pages in a page** never picks that page, and picks only pages with the page's effective locale (its own, or that of its nearest ancestor). A page without locale does not restrict. Both rules apply before `total`, `limit` and `offset`.
- **An item delivered on its own**, by its id, picks without either rule.

**Entries picked by hand.** A selection may list the ids of the entries to pick instead of, or as well as, a type:

```json
"entries": { "pick": "pages", "ids": ["<id of C>", "<id of A>", "<id of B>"], "limit": 6 }
```

- The entries come in the listed order. Ids the server does not hold are left out; the content holding the selection is still delivered.
- Without `type`, entries of any type of the picked kind are picked. A `type`, filters and `below` restrict the listed entries; `total` counts those that remain, before `limit` and `offset`.
- A stated `order` replaces the listed order: `{ "pick": "pages", "ids": [...], "order": [{ "property": "sortDate", "direction": "desc" }] }` picks the listed pages, newest first.
- In a page, the page itself is never picked, but listed pages are not restricted to its locale: the publisher lists the language version to show, for example a page of the fallback language.
- The public query does not accept `ids`.

The public query offers the same without authentication: `GET /api/v1/query/pages?type=article,event&in.categories=<id>&order=-sortDate&limit=6&locale=de-DE`. `locale` restricts pages to that effective locale; a malformed locale is answered with 400, an undefined type with 404. See the [OpenAPI specification](./spec/feServerAPI.yaml).

### Helpers

Handlebars templates can use these helpers of the server, besides the built-in ones of Handlebars (`if`, `each`, `with`, `lookup`, …):

| Helper | Example | Result |
|---|---|---|
| `uppercase`, `lowercase` | `{{uppercase name}}` | the text in upper or lower case |
| `eq`, `lt`, `gt` | `{{#if (eq layout "wide")}}` | a comparison, for use in `if` |
| `truncate` | `{{truncate text 40}}` | the first 40 characters |
| `truncate` with suffix | `{{truncate text 200 "…"}}` | a longer text cut at the last word boundary within 200 characters, followed by the suffix; a text that fits stays unchanged |
| `formatDate` | `{{formatDate date "EEEE, d. MMMM yyyy"}}` | the date with an ICU pattern, names in the page's locale: `Freitag, 12. März 2027` |
| `sameDate` | `{{#if (sameDate from to "month")}}` | whether two dates share the `year`, `month` or `day` (default) |
| `daysBetween` | `{{#if (gt (daysBetween start end) 1)}}` | the number of calendar days from the first date to the second, negative if it lies before; no value if either is not a date |
| `formatFileSize` | `{{formatFileSize size}}` | a number of bytes with a unit in the page's locale: `1,23 MB` (`de-DE`), `1.23 MB` (`en-US`); units of 1024, or `base=1000`; at most two decimals, or `decimals=1`; `locale="en-US"` as for dates; nothing for a value that is not a number of zero or more |
| `json` | `{{json data}}` | the value as JSON, for debugging |
| `omit` | `(omit this "picture")` | the object without the named properties |
| `pick` | `(pick this "title" "name")` | the object with only the named properties |
| `object` | `(object headline=title kicker=(object type=docType))` | a new object of the named arguments; `{}` without any |

`formatDate`, `sameDate` and `daysBetween`:
- **Values:** a date `YYYY-MM-DD` is that calendar day; a date-time with `Z` or an offset is shown in `TIME_ZONE`, and `sameDate` and `daysBetween` compare it there; anything else renders as nothing (`sameDate` answers false, `daysBetween` gives no value). The data keeps the values as published.
- **Locale:** names of months and weekdays are given in the effective locale of the page (`@locale` in every template), or in `locale="en-US"` passed to the helper; without both in English.
- **Pattern letters:** `y`, `yy` (two digits), `yyyy`; `M`, `MM`, `MMM`, `MMMM` (and `L` likewise); `d`, `dd`; `E` to `EEE` (short weekday), `EEEE`; `H`, `HH`, `h`, `hh`, `a`; `m`, `mm`; `s`, `ss`. Text in single quotes is literal, `''` is a quote. Other letters are shown as they are and logged once.
- **Patterns per language** can live in a shared document: `{{formatDate date lang.dateFormat}}`.
- **Ranges** are composed: `{{#if (sameDate from to "month")}}{{formatDate from "d."}}–{{formatDate to "d. MMMM yyyy"}}{{else}}…{{/if}}` gives `12.–14. März 2027`.

`omit` and `pick` take names as further arguments, as lists, or both. They let one shared item be shown differently in different places. A contact list whose data holds `hide: ["contactEmail", "contactPhone"]` shows its contacts without those parts:

```handlebars
{{#each contacts}}<li>{{render '@contact-card' (omit this ../hide)}}</li>{{/each}}
```

`object` builds the nested values a frontend template expects from raw data, so a set can use the template as it is. A teaser with a kicker and an event date:

```handlebars
{{render '@teaser' (object
  headline=teaser.headline
  kicker=(object docType=teaser.docType publicationDate=(formatDate teaser.publicationDate "dd.MM.yy"))
  end=(object date=(formatDate teaser.event.endDate "dd.MM.yy") moreThanTwoDays=(gt (daysBetween teaser.event.startDate teaser.event.endDate) 1)))}}
```

### Shared data

Data that every page needs, such as interface labels, is published once as a shared document and is available in every template under its name. The manifest lists the names in `shared`; a document under another name is refused.

```
curl -X PUT -H 'X-Api-Key: <key>' -H 'Content-Type: application/json' \
  -d '{"label": {"menu": "Menü"}}' 'http://localhost:8080/api/v1/backend/shared/lang?locale=de-DE'
```

- `GET` on the same path reads a document, `DELETE` removes it, and `GET /api/v1/backend/shared` lists what is stored.
- Without `locale`, a document applies to every locale that has no document of its own. A page receives, for each name, the document of its effective locale, else the one without locale, else an empty object; documents are not merged. An item rendered by its id receives the documents without locale.
- A replaced document shows on the next request; the pages are not published again.

### Handlebars templates

- Every template is addressed by its handle: `@` and its file name without extension, wherever it lies (`templates/molecules/teaser/teaser.hbs` is `@teaser`). A suffix such as `@teaser--wide` is ignored.
- `{{> @teaser}}` includes a template; `{{render "@teaser" context merge=true}}` renders one with a context. Without a context, `render` uses the value under the handle in the page data, or an empty context; fixture data is never used.
- `{{#extend "@base"}}{{#content "main"}}...{{/content}}{{/extend}}` fills the blocks a layout defines with `{{#block "main"}}default{{/block}}`.
- The context of a page or item template is its data, with the bound slots and, in place of a selection, the list of picked entries (id, type, data; for pages also metadata and path).
- The shell receives `body`, `title`, `metadata`, `locale`, `styles` and `scripts` (those of the set under the public path, then the page's assets).
- Helpers come from the server only; a set cannot add any. Files other than templates, such as fixture scripts of a pattern library, are not loaded.

The set's `language` decides the template engine for everything the set renders; a request cannot choose another one. The lists of pages and items and the error pages are rendered with the generic templates under `templates/<language>/` of the set (`pages/page-list`, `items/item-list`, `errors/error`, layout `layouts/main`). Pages and items of a set in Pug or Mustache are rendered with `pages/page` and `items/item` there, since types, handles and slot bindings exist for Handlebars only.

### Activation

The server validates the configured set when it starts and falls back to the default set if it is not valid, logging every problem. A new version is activated without a restart:

```
curl -X POST -H 'X-Api-Key: <key>' http://localhost:8080/api/v1/backend/template-set/activate
```

The answer names the set and lists stored pages and items that are not valid against its type definitions; an invalid set is answered with 422 and every problem, and the active set stays. `GET /api/v1/version` reports the active set.

### Running a released server with your own set

The set lives in the project, not in the server. Install the server unchanged, as a dependency or as the Docker image, and point it at the set:

```
TEMPLATE_SET=/srv/my-site/set node node_modules/frontend-server/src/index.js

docker run -p 8080:8080 -v /srv/my-site/set:/set:ro -e TEMPLATE_SET=/set frontend-server
```

If the frontend's build output should stay as it is, keep the manifest, types and shell in a description directory and add the build output with `TEMPLATE_BUNDLE`.

## Testing

### Test Types

The project has two types of tests:

- **Unit Tests**: Test individual components in isolation
- **Functional Tests**: Test API endpoints through HTTP requests, including hierarchical routing and template rendering

### Running All Tests

```
make test
```

Or:

```
npm test
```

### Running Specific Test Types

```
# Run only unit tests
make test-unit

# Run only functional tests
make test-functional

# Run tests in Docker containers
make test-unit-docker
make test-functional-docker
```

### Running Tests in Watch Mode

```
# All tests in watch mode
make test-watch

# Unit tests in watch mode
make test-unit-watch

# Functional tests in watch mode
make test-functional-watch
```

### Running Specific Test Files

For tests involving hierarchical routing and template rendering, you may want to run specific test files:

```bash
# Run hierarchical routing tests
npx jest tests/functional/hierarchical-routing.test.js

# Run template rendering tests
npx jest tests/functional/template-rendering.test.js
```

The tests use a server reset mechanism to ensure proper isolation between tests, allowing them to be run together or individually.

### Test Coverage

```
# Generate coverage report for all tests
make test-coverage

# Generate coverage for specific test types
npm run test:unit:coverage
npm run test:functional:coverage
```

Coverage reports are available in `.build/reports/coverage/`.

### Benchmarks

`bench/` holds scripts that measure what a request costs for sites of growing size; they write their databases to `data/bench/` and remove them afterwards:

- `ddev exec -s node node --expose-gc bench/menus.mjs [pages ...]`: reading, building, computing and rendering the menus, with and without the page tree cache, and the memory of the tree.
- `ddev exec -s node node bench/sync.mjs [pages]`: page requests to a server of its own on port 8090, on their own and while pages are being published.
- `ddev exec -s node node bench/selections.mjs [pages ...]`: one page selection like a teaser list (two types, a category filter, newest six), without and with holding page and locale. Results are recorded in the OpenSpec change `page-lists`.

The page tree that menus are computed from is kept between requests and rebuilt on the first request after a page is published or removed. Results are recorded in the OpenSpec change `cache-page-tree`.

## CI/CD with GitHub Actions

This project includes GitHub Actions workflows for continuous integration:

- **Standard Testing Workflow** (`test.yml`): Runs unit and functional tests separately, generates coverage reports.
- **Matrix Testing Workflow** (`test-matrix.yml`): Tests different Node.js versions (20, 22) with both unit and functional tests.
- **Docker Testing Workflow** (`docker-test.yml`): Runs tests in Docker containers, simulating production environment.

The test results and coverage reports are available as artifacts in GitHub Actions.

## Makefile Commands

Run `make help` to see all available commands.

## License

This project is licensed under the Unlicense - see the [LICENSE](LICENSE) file for details.
