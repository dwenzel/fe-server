# Changelog

## 0.6.0 – 2026-12-25

An unknown address or a page that cannot be displayed now shows an error page of the project instead of the server's prototype page. The API key is compared in constant time and must have at least 32 characters; installations with a shorter key must replace it, see the breaking change below.

### Breaking changes

- The API key must have at least 32 characters. Outside the test environment (`NODE_ENV=test`) the server does not start with a shorter `API_KEY`; it names the setting and its length and exits with status 1. Generate a key with `openssl rand -hex 32`, and give the publishing side the same key.

### Security

- The backend API compares the key sent in `X-Api-Key` in constant time (both values are hashed and compared with `timingSafeEqual`), so the time of a refused request reveals nothing about the key.

### Added

- Error pages for the project: an HTML error answer, such as 404 for an unknown address, shows the page the source names for the status in the shared document `errors`, else the error template the set declares in its manifest under `errors`, else a built-in page. The answer stays at the requested address with the error status. Locale, shared data and menus come from the nearest stored page above the address.
- The backend accepts the shared document `errors` whether or not the set lists it; the name is reserved for error pages.
- The example set declares a `default` error template.

### Changed

- The built-in error page is a plain document with the status and a short message. It no longer uses the layout `layouts/main` of the set, and it shows no server name, no links into the API and no stack trace. The generic `errors/error` templates of the default and example sets are neutral too.
- An error while delivering a page requested as HTML is answered with the error page instead of a JSON error.
- The Compose file uses a 32-character test key (`compose-test-key-not-for-production-use`) instead of `test-api-key`.

### Development

- CI audits dependencies with `npm audit`, nightly and as a step of other workflows. The server fails on high or critical vulnerabilities in its runtime dependencies, before the tests and before an image is pushed. The documentation site fails on high or critical in any of its dependencies, before it is built and deployed.
- Dependabot proposes updates for npm (server and documentation site) and GitHub Actions.

## 0.5.0 – 2026-12-24

Pug and Mustache become optional template engines; the server and the image carry only Handlebars. Installations with a set in Pug or Mustache must install its library, see the breaking change below. Sets in Handlebars need no action. Type definitions can bind selections for templates, so that the picked entries reach a template under their own key and in the shape it expects.

### Breaking changes

- Pug and Mustache are optional template engines. Their libraries are no longer installed with the server, and the container image contains only Handlebars. A set in Pug or Mustache needs its library in the directory `engines/` of the server (`npm install pug@3` or `mustache@4` there, or in an image derived from the published one). Without it, the set is not valid, validation names the package, and the server keeps or starts with its default set. Sets in Handlebars need no action.

### Added

- Type definitions can bind selections for templates (`selections`): the picked entries reach the template under another key, as one entry (`as: one`), and in the shape a pattern expects, built from a base object (`entryBase`) and values at paths (`entryData`: `id`, `type`, `path`, `data…`, `metadata…`). Entry keys may be dotted for nested positions. The JSON delivery is unchanged.
- List slots take `entryBase` as well: each entry can start from the child's data, and `entryData` keys may be dotted.
- The example set has a type `page-teasers` that uses both forms.

### Operation

- The server and the image have 38 fewer runtime packages (118 instead of 156).
- Example sets in Pug and Mustache: `examples/pug-set`, `examples/mustache-set`.

## 0.4.1 – 2026-12-24

A publish removes fewer cached pages: lists that name their entries by id no longer depend on every page or item type. No settings or API change.

### Fixes

- Page cache: a selection that lists pages or items by id now depends on those entries only. Before, it depended on every type it could pick, so a write of any page or item of such a type removed it, although its result could not change.

## 0.4.0 – 2026-12-23

A publish no longer empties the whole page cache: it removes only the pages that show what it changed. No settings or API change.

### Operation

- Page cache: while a page is rendered, the server notes what it reads (the page and its items, items and pages shown by id or picked by selections, menus and breadcrumbs, shared documents). A write removes only the cached pages that read something it changed; the others stay cached. Creating, removing or moving a page, changing its address segment, locale or root flag, and activating a template set still clear everything.
- A page rendered while a write happens is kept only if it did not depend on that write.
- With `LOG_LEVEL=debug`, every write logs how many cached pages it removed.

## 0.3.0 – 2026-12-23

Adds the container image and a clean stop on SIGTERM, and reduces the runtime dependencies. Two changes need action when upgrading: `API_KEY` is now required, and log files are written only with `LOG_DIRECTORY`.

### Breaking changes

- The server no longer falls back to a built-in API key. Outside the test environment (`NODE_ENV=test`) it does not start without `API_KEY` and names the missing setting. Installations that relied on the fallback must set a key.
- Log files are written only when `LOG_DIRECTORY` names a directory; by default the server logs to standard output only and no longer creates `logs/`. Installations that read `logs/combined.log` or `logs/error.log` set `LOG_DIRECTORY`.

### Operation

- Container image `ghcr.io/dwenzel/fortlet-server` for linux/amd64 and linux/arm64, published for each release tag as `<version>`, `<major>.<minor>` and `latest`. It runs as an unprivileged user, keeps content and files in the `/data` volume, takes the template set from `/srv/set` (mounted or copied into a derived image), and declares a health check.
- The server stops on SIGTERM and SIGINT: requests in flight finish for up to 8 seconds, then the database is closed and the process exits with status 0.
- The directory `data/` in the server's directory is no longer created at start unless the content database is kept there.

### Development

- CI actions updated to versions that run on Node 24.
- Fewer runtime dependencies: axios, swagger-ui-express and body-parser removed (none was used, or Express's own JSON parsing does the same), uuid moved to the development dependencies, node-fetch replaced by Node's built-in fetch in the import tool. Production installs and the container image hold 156 packages instead of 180.

## 0.2.0 – 2026-12-23

Adds the full text search. Template sets without a search section and servers without `SEARCH_ENGINE` behave as in 0.1.0.

### Search

- Full text search of the published pages, independent items and files. The template set names in its manifest which types and fields are indexed; the server builds the documents itself and keeps the index up to date after every publication, through a queue that waits while the engine is down.
- Engines: built in (SQLite FTS5, for small sites and tests) or Apache Solr 9 with German and English stemming and the text of PDF and other files (configset in `docker/solr/fortlet`).
- Public query `GET /api/v1/search` and results pages rendered with the template set; the engine is never exposed.
- Backend routes for the search status and a rebuild of the index.
- In a set with a search section, `search` is reserved: no shared data or menu may use the name, since results pages receive the search data under it.

### Documentation

- Evaluation: browser figures repeated with the same web fonts, styles and scripts on both systems.

## 0.1.0 – 2026-12-23

First release. Fortlet has been tried with a real website of about 1,700 pages (see [Evaluation](https://dwenzel.github.io/fe-server/evaluation/)). The interface may still change before 1.0.

### Content

- Pages and items, with items held in named slots; items embedded in a page or published on their own and used in many places.
- Type definitions in JSON Schema: every page and item is checked against its type on receipt.
- Selections: lists of pages or items by type, filter and order, or picked by id, resolved on delivery.
- Shared data, such as contacts or settings used on many pages.
- Batches: many pages and items in one request, applied together.
- Targets and publishing status.
- Files: upload by content digest, delivery with byte ranges; file redirects as a provisional bridge to the source.
- Locales and time zone per site.

### Templates

- Template sets built from an existing frontend: Handlebars templates, layouts, partials and helpers, deployed to the server without the CMS.
- Menus, email protection, formatting helpers.

### Delivery

- Endpoints: data of other systems, proxied and cached.
- Page cache in memory.
- Compression of responses (brotli, gzip), with compressed copies of cached pages; can be switched off behind a reverse proxy.

### Known limitations

- One process; the page cache is not shared and is cleared completely on every publish.
- The server does not exit on SIGTERM; stop it with SIGKILL.
- Not published to npm yet.
