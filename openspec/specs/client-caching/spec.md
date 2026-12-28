# client-caching Specification

## Purpose

Client caching tells browsers and caches in between how long they may keep what the server sends: lifetimes for pages and views, revalidation with entity tags, versioned addresses for the static files of the template set, and headers for error answers and the backend API.

## Requirements

### Requirement: Caching headers of pages and views
The server SHALL send `Cache-Control: public, max-age=<n>` with every page and view answer of status 200, where `<n>` is the lifetime of the page or view; without one it SHALL use `CLIENT_CACHE_PAGE_MAX_AGE`, and when that is 0 (the default) it SHALL send `no-cache` instead. When `CLIENT_CACHE_SHARED_MAX_AGE` is set, the server SHALL add `s-maxage=<n>`.

#### Scenario: Page with a lifetime
- **WHEN** a browser requests a page stored with `cache: { maxAge: 86400 }`
- **THEN** the answer has `Cache-Control: public, max-age=86400`

#### Scenario: Page without a lifetime
- **WHEN** a browser requests a page stored without `cache` and no caching setting is configured
- **THEN** the answer has `Cache-Control: no-cache`

#### Scenario: Operator default and shared lifetime
- **WHEN** `CLIENT_CACHE_PAGE_MAX_AGE=60` and `CLIENT_CACHE_SHARED_MAX_AGE=300` are set and a page has no lifetime
- **THEN** its answers have `Cache-Control: public, max-age=60, s-maxage=300`

#### Scenario: Answer from the page cache
- **WHEN** a page with a lifetime is served from the page cache, plain or compressed
- **THEN** it has the same `Cache-Control` as when it was rendered

### Requirement: Revalidation of pages and views
Every page and view answer of status 200 SHALL carry an entity tag, and a request whose `If-None-Match` matches it SHALL be answered with 304 and no body, whether the answer was rendered or came from the page cache, and in every encoding.

#### Scenario: Unchanged page
- **WHEN** the browser requests the page again with `If-None-Match` set to the entity tag it received, and the page has not changed
- **THEN** the server answers 304 without a body

#### Scenario: Page published again
- **WHEN** the page was published again with other content, and the browser sends the old entity tag
- **THEN** the server answers 200 with the new content and a new entity tag

#### Scenario: View answer from the page cache, compressed
- **WHEN** a view answer is served from the page cache as a gzip copy
- **THEN** it has the entity tag of that copy, and a matching `If-None-Match` gives 304

### Requirement: Versioned addresses of the set's static files
When a template set is activated, the server SHALL compute the set hash: the first 10 hexadecimal characters of a SHA-256 over the relative path and content of every static file of the set, in path order. The static files of the set SHALL be addressed as `<publicPath>/<set hash>/<file>`, and the shell's stylesheets and scripts named in the manifest SHALL get these addresses.

#### Scenario: Shell assets
- **WHEN** the manifest names `css/site.css` as a style and the public path is `/assets`
- **THEN** the rendered shell refers to `/assets/<set hash>/css/site.css`, where the set hash has 10 hexadecimal characters

#### Scenario: References inside a stylesheet
- **WHEN** `css/site.css` refers to `../fonts/text.woff2` and is loaded from `/assets/<set hash>/css/site.css`
- **THEN** the browser requests `/assets/<set hash>/fonts/text.woff2`, which is answered as a versioned file

#### Scenario: Another set activated
- **WHEN** a set in which any static file differs is activated
- **THEN** its set hash differs, and pages rendered afterwards refer to the files with the new set hash

### Requirement: Helper for addresses of the set's files
Handlebars templates SHALL have a helper `asset` that gives the versioned address of a file of the set. For a file that does not exist it SHALL give the address without the set hash, and the server SHALL log a warning once per file and set.

#### Scenario: Helper in a template
- **WHEN** a Handlebars template contains `{{asset "img/logo.svg"}}` and the file exists in the set
- **THEN** the output is `/assets/<set hash>/img/logo.svg`

#### Scenario: Unknown file in the helper
- **WHEN** a template contains `{{asset "img/missing.svg"}}`
- **THEN** the output is `/assets/img/missing.svg` and the log has one warning naming the file and the set

### Requirement: Caching headers of the set's static files
A request below `<publicPath>/<current set hash>/` SHALL be answered with the named file of the active set and `Cache-Control: public, max-age=<CLIENT_CACHE_ASSET_MAX_AGE>, immutable` (default 31536000). A request without a set hash SHALL be answered as before, with `Cache-Control: no-cache`.

#### Scenario: Current set hash
- **WHEN** a browser requests `/assets/<current set hash>/css/site.css`
- **THEN** the answer has the file and `Cache-Control: public, max-age=31536000, immutable`

#### Scenario: Address without set hash
- **WHEN** a browser requests `/assets/css/site.css`
- **THEN** the answer has the file and `Cache-Control: no-cache`

### Requirement: Outdated set hashes
A request whose first segment below the public path consists of 10 lowercase hexadecimal characters, is not the current set hash, and names no existing directory of the set SHALL be answered with the current file of that name and `Cache-Control: no-cache`.

#### Scenario: Outdated set hash
- **WHEN** a browser requests `/assets/0000000000/css/site.css` after another set was activated
- **THEN** the answer has the current `css/site.css` and `Cache-Control: no-cache`

#### Scenario: Directory that looks like a set hash
- **WHEN** the set has a directory `deadbeef00` and a browser requests `/assets/deadbeef00/a.png`
- **THEN** the server answers with that file of the directory, not as an outdated set hash

### Requirement: Caching headers of error answers and the backend API
Answers of page and view delivery with status 404 or another client error SHALL carry `Cache-Control: no-cache`. Answers with a server error (5xx) SHALL carry `Cache-Control: no-store`. Every answer below `/api/<version>/backend/` SHALL carry `Cache-Control: no-store`. Uploaded files, search answers and endpoint answers SHALL keep the headers they have.

#### Scenario: Page not found
- **WHEN** a browser requests a path that is no page
- **THEN** the 404 answer has `Cache-Control: no-cache`

#### Scenario: Server error
- **WHEN** rendering a page fails with status 500
- **THEN** the answer has `Cache-Control: no-store`

#### Scenario: Backend API
- **WHEN** a source system reads `/api/v1/backend/cache/status`
- **THEN** the answer has `Cache-Control: no-store`

#### Scenario: Uploaded file unchanged
- **WHEN** a browser requests a file under `/files/`
- **THEN** it still has `Cache-Control: public, max-age=31536000, immutable`

### Requirement: Client caching settings are checked at start
The settings `CLIENT_CACHE_PAGE_MAX_AGE`, `CLIENT_CACHE_SHARED_MAX_AGE` and `CLIENT_CACHE_ASSET_MAX_AGE` SHALL accept whole numbers of seconds, 0 or more. The server SHALL NOT start with another value, and SHALL name the setting in its log.

#### Scenario: Invalid value
- **WHEN** the server starts with `CLIENT_CACHE_PAGE_MAX_AGE=soon`
- **THEN** it does not start and logs a message naming `CLIENT_CACHE_PAGE_MAX_AGE`
