# Changelog

## 0.15.0 – 2026-12-29

### Added

- Redirect pages (see the publishers documentation, "Redirect pages"): the new page property `redirect` makes a page answer its address with a redirect, to a page by id (`page`), to its first child page in menu order (`firstChild: true`) or to an `http`/`https` address (`url`), with `status` 301, 302, 303, 307 or 308 (default 307). The pages below it are delivered as usual.
  - The target is found when the address is requested, so it follows publishes. Redirect pages as targets are followed up to five steps. The query string is kept; HTML and JSON requests get the same redirect.
  - Without a reachable target (not stored, no child page, a loop, more than five steps) the address answers 404.
  - A redirect page has no `type`, `data` or `slots`; a page that states them with `redirect` is refused with 400. When a page becomes a redirect page, its items are removed.
  - Menus, breadcrumbs and languages menus list it with its own path. Page selections by type never pick it; selections by id list it. The search index holds no document for it.
  - The answer carries `Cache-Control` as a page would; the page cache does not keep it.

## 0.14.0 – 2026-12-29

### Added

- Record pages (see the template documentation, "Record pages"): a template set declares in the new manifest entry `records` that pages of a type answer addresses below them, such as `/careers/ad/job/energy-consultant-48229445`, with a record from the kept answer of an endpoint (`ENDPOINTS`). Options: `endpoint`, `key`, `list`, `query`, `segment`, `match` (`whole`, `last` or `first`) and `separator`. The page renders with the record as the shared data `record`; as JSON, it carries the record under `record`.
  - An unknown key, an address in another form and a record part over 200 characters or with other characters than letters, digits, `-`, `_` and `.` answer 404 in the context of the record page. Without a usable endpoint answer, a record address answers 502, or 504 after a timeout.
  - The page cache keeps each record address no longer than the endpoint answer it was rendered from, and `max-age` and `s-maxage` are limited the same way.
  - `record` cannot name shared data or a menu in a set with record pages. An endpoint the server does not configure is logged at activation; its record addresses answer 404.
  - The example set has a record page type `job-ad` for the endpoint `jobs`. The functional tests configure that endpoint next to `probe`.

### Changed

- Development: Babel 8 (`@babel/core` and `@babel/preset-env`) instead of 7, which Jest uses to load the code in tests. Running the tests now needs Node.js `^22.18.0 || >=24.11.0`; the server's own requirement is unchanged.

## 0.13.1 – 2026-12-29

### Fixed

- Page selections with `below` are faster. The count now starts from the subtree only when it has fewer pages than the selected types; before, it started from any subtree below 2000 pages, even for a type with a handful of pages. The subtree of a page is kept until the next write, so several selections below the same page compute it once. A start page with three such selections renders in about 7.5 ms instead of 13 ms (page cache off, measured on a copy of a site with about 2,100 pages). Results are unchanged.

## 0.13.0 – 2026-12-28

### Added

- Caching headers for browsers (see the operators documentation, "Caching in browsers"):
  - Pages and views are sent with `Cache-Control: public, max-age=<n>`, where `<n>` is the lifetime of the page (new page property `cache: { maxAge }`) or view (new manifest option `cache: { maxAge }`). Without one they are sent with `CLIENT_CACHE_PAGE_MAX_AGE` (default 0, which sends `no-cache`). `CLIENT_CACHE_SHARED_MAX_AGE` adds `s-maxage`. Pages from the page cache carry the same header.
  - The static files of the template set get one hash over all of them, computed at activation, in their address: `/assets/<set hash>/css/site.css`. The shell's styles and scripts get it by themselves; the new Handlebars helper `asset` gives it for other files. With the current hash, files are sent with `public, max-age=31536000, immutable` (`CLIENT_CACHE_ASSET_MAX_AGE`).
  - Client errors of page and view delivery are sent with `no-cache`, server errors with `no-store`, every answer of the backend API with `no-store`.

### Changed

- Static files of the template set addressed without the set hash are sent with `Cache-Control: no-cache` instead of Express' `public, max-age=0`. Both revalidate.
- The shell of Handlebars sets receives the manifest's styles and scripts with the set hash in the address. A test or tool that compares these addresses literally needs to allow for it.

### Fixed

- Compiling a type that uses selections no longer logs Ajv's strict-mode warning "use allowUnionTypes to allow union type keyword". The selection schema writes its value unions with `anyOf`; what it accepts is unchanged.

## 0.12.0 – 2026-12-28

The provisional file redirects are removed. Installations that still set `FILE_REDIRECTS` get a warning at start and should remove it, see the breaking change below.

### Breaking changes

- The provisional setting `FILE_REDIRECTS` is removed: the server no longer redirects file paths such as `/fileadmin/...` to a file host. Requests under a former prefix are answered like any other path (a page or 404). A server that still has the setting logs a warning at start and ignores it. Serve applications whose data carries such paths through [views](documentation/templates/views.md), whose files are uploaded, or give files absolute addresses; remove the setting from the environment, and the file host from the Content Security Policy if it was only there for the redirects.

## 0.11.0 – 2026-12-28

Views can choose entries by conditions relative to the day, such as current and archived entries, and can read parts of shared documents chosen by a request parameter, such as settings per site, with a fallback.

### Added

- Views: a filter parameter maps values to conditions (`equals`, `in`, a range with `from`/`to`, bounds relative to the day of delivery such as `{ today: -1 }`), and `absent` gives the condition used when the request lacks the parameter, for example current and archived entries by an archive date.
- Views: a shared part of the answer can be `{ path, fallback }`, with placeholders `{<parameter>}` in `path` that take the request's value, such as settings per site; the fallback applies when the parameter is absent or the path is missing. Parameters with `to: path` only fill placeholders.

## 0.10.0 – 2026-12-28

Browser applications that loaded their data from the CMS through an endpoint can now be served from the server's own published content, through views the template set declares. Operators can read the figures of the page cache and the endpoint cache through the backend API.

### Breaking changes

- The path `/views/` is now served by the views. Pages below a top-level page with the address segment `views` can no longer be reached; the top-level page itself still can. Give such a page another address segment.

### Added

- Views: a template set declares JSON answers for browser applications under `views` in its manifest, served at `GET /views/<name>`. A view picks its entries with a selection, accepts the application's own query parameters (mapped to types, filters, limit, offset and locale, or ignored), shapes each entry like a selection binding and wraps the entries with a total, fixed values and parts of shared documents. Answers are kept in the page cache per query string and removed by writes of the picked types and the shared documents read. Applications that loaded data from the CMS through an endpoint can be served from the server's own content. See documentation/templates/views.md.
- The setting `VIEW_MAX_ITEMS` (default 2000): the most entries a view answers.
- `GET /api/v1/backend/cache/status`, with the API key, gives the figures of the page cache and the endpoint cache (entries, bytes counted against the limit, the limit and the lifetime; `null` for a cache that is off) and the memory of the server process. The page cache also gives the number of content writes and what the last one removed.

### Security

- nodemon, used in development only, gets minimatch 11.0.8 or later; the version it asked for had two moderate advisories.

## 0.9.0 – 2026-12-27

Language switches whose templates expect another shape, as patterns from a frontend build often do, can now be drawn from a `languages` menu without changing the templates.

### Breaking changes

- Entries of `languages` menus have the new field `language`. A set whose language menu already uses `language` as an `entryData` key, or renames another field to `language`, is not activated; the problem names the menu. Choose another name in the manifest.

### Added

- Entries of `languages` menus carry `language`: the primary language subtag of the locale, in lower case (`de` for `de-DE`, `pt` for `pt_BR`). Like the other fields, it can be renamed, for example to `twoLetterIsoCode`.
- Menus of every kind take the option `minEntries`: a menu with fewer entries on its first level counts as a menu without entries (`null` when it wraps its entries, else an empty list). `minEntries: 2` leaves out the language switch of an untranslated page, or a breadcrumb that would show the start page alone.
- Menus that wrap their entries (`entries`) take the option `values`: fixed values (texts, numbers, booleans) that the wrapping object carries next to the entries, such as `{ available: true }`. A menu without entries stays `null` and carries none.

## 0.8.0 – 2026-12-26

Template sets can be written in YAML, can draw language switches and breadcrumbs without hidden pages, and can declare a Content Security Policy, which the server completes per page with the hashes of its inline scripts. The server now calls itself Fortlet everywhere. Installations that compare the `server` value of `GET /api/v1/version`, or address the Compose containers by name, must act, see the breaking changes below. Pages now carry a Content Security Policy in report-only mode by default, which blocks nothing.

### Breaking changes

- The server uses its name Fortlet where it still said Frontend Server: `GET /api/v1/version` answers `"server": "Fortlet"`, the OpenAPI document is titled Fortlet API, log entries carry the service `fortlet`, and the layouts of the default and example sets show Fortlet. Tools that compared the `server` value with `Frontend Server API` must compare with `Fortlet`.
- The Compose file and the Makefile name their containers `fortlet` and `fortlet-test`.

### Added

- Breadcrumb menus take the option `hidden`: `show` (default) lists pages marked hidden as before, `skip` leaves every hidden page on the line out, the current page included, and keeps the pages below them. The example set's breadcrumb skips hidden pages.
- The manifest and the type definitions of a template set can be written in YAML: `template-set.yaml` or `template-set.yml`, and `.yaml` or `.yml` files in `types/`. JSON files keep working, and a set may mix both. YAML is read as plain data (no custom tags; dates stay text; a duplicate key is an error), and errors name the file, line and column. Two files for the same thing, such as `template-set.json` beside `template-set.yaml`, are reported and the set is not activated. The image uses `/srv/set` when it holds a manifest under any of the three names. The example set is written in YAML.
- Language menus: a page can name the page it translates in `translationOf`, and a set can declare a menu of the kind `languages`, which lists the current page in every language it is published in (title, path, locale, current), ordered by `LOCALES`. A new translation appears in the menus of its group without republishing the other pages. A republication that changes a page's `translationOf` removes the cached pages of both translation groups. The example set draws a language switch.
- Content Security Policy: a set can declare `contentSecurityPolicy` in its manifest, and every HTML page rendered from it, error pages included, carries the policy with the SHA-256 hashes of the page's inline scripts in `script-src`. The hashes are kept with the page in the page cache. `CONTENT_SECURITY_POLICY` chooses `report-only` (default), `enforce` or `off`; `CSP_REPORT_URI` names a collector of violation reports. We recommend running with `report-only` until pages report no violations, then switching to `enforce`. The example set declares a policy, and the class `js` is now set by an inline script of its shell. Uploaded files other than SVG carry the policy `default-src 'none'; style-src 'unsafe-inline'; sandbox` in the chosen mode; SVG files keep their enforced policy in every mode.

### Development

- js-yaml is a runtime dependency. The code imports it by name, so it also works with js-yaml 5.

## 0.7.0 – 2026-12-26

Security release. The backend API limits failed authentication per address and can be restricted to a port and to client addresses of its own. Cross-origin access is limited to public reads, every response carries security headers, and the image contains no package manager and is scanned for vulnerabilities. Installations that derive an image to add Pug or Mustache, or that frame Fortlet pages from another origin, must act, see the breaking changes below.

### Breaking changes

- The image contains no package manager (npm, npx, corepack, yarn). A derived image that runs `npm install` on top of the published one fails. Install optional template engines in a build stage of the derived image and copy `engines/` in, as described under Optional template engines in the container documentation.
- Responses carry `X-Frame-Options: SAMEORIGIN`. A page of another origin can no longer show Fortlet pages in a frame. `FRAME_OPTIONS=off` restores the previous behaviour, `DENY` forbids frames altogether.

### Security

- Failed authentication at the backend API is limited per client address: after `AUTH_FAILURE_LIMIT` failures (default 10) within `AUTH_FAILURE_WINDOW` seconds (default 60), the address is answered with 429 and `Retry-After` for that time, without comparing the key. `AUTH_FAILURE_LIMIT=0` turns the limit off. Behind a reverse proxy, `TRUST_PROXY` names the proxies trusted to give the client address in `X-Forwarded-For`; without it, the limit counts the proxy's address. The counts are kept in memory per server process and start again after a restart.
- The backend API can be restricted: `BACKEND_PORT` gives it a port of its own (listening on `BACKEND_HOST`), which serves only the backend API and the health endpoint; backend paths then answer 404 on the public port. `BACKEND_ALLOWED_ADDRESSES` takes addresses and CIDR ranges (IPv4, IPv6); backend requests from other addresses answer 403. Without these settings, nothing changes.
- CORS headers are sent only for public reads (GET and HEAD outside `/api/<version>/backend`) and without credentials. Before, every path, the backend API included, allowed any origin; browser code on another origin that called the backend API directly no longer works. `CORS_ORIGINS` takes `*` (default), `off`, or a comma-separated list of origins.
- Every response carries `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin` and `X-Frame-Options` (see above), and no longer `X-Powered-By`. `HSTS_MAX_AGE` adds `Strict-Transport-Security`. `SECURITY_HEADERS=off` leaves all of them to a reverse proxy.
- The server does not start with an unusable value in one of these settings; it names the setting and exits with status 1.

### Development

- CI scans the container image before it is pushed and fails on high or critical vulnerabilities that have a fixed version; it also scans the published `latest` image nightly. Images up to 0.6.0 fail the nightly scan because of the npm they contain; 0.7.0 does not contain it.
- Dependabot groups the updates of `@babel/*`; the Babel plugin `syntax-import-meta` was removed.
- The logger test waits for its log files instead of a fixed time.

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
