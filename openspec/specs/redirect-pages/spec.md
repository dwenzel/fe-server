# redirect-pages Specification

## Purpose

Redirect pages are pages that forward visitors to another page or address, such as a section page that only leads to its first subpage. They keep their place in the page tree, so the pages below them can be published and delivered.

## Requirements

### Requirement: The redirect property of a page
A page MAY carry `redirect`, an object with exactly one target and an optional `status`. The target SHALL be `page` (the id of a page), `firstChild` (the value `true`) or `url` (an absolute `http` or `https` address). `status` SHALL be 301, 302, 303, 307 or 308. The system SHALL reject any other `redirect`, naming the location, and SHALL store and deliver it with the page. It SHALL NOT require the target page to be stored.

#### Scenario: Not yet stored target
- **WHEN** a client writes a page whose `redirect` names a page id that is not stored
- **THEN** the system stores the page

### Requirement: A redirect page has no content of its own
A page with `redirect` SHALL NOT carry `type`, `data` or `slots`; the system SHALL reject such a page with status 400, naming the property. It SHALL NOT validate a redirect page against the page type `default`. All other page properties, such as `navigation`, `locale`, `translationOf` and `cache`, apply as for other pages.

#### Scenario: Redirect page with data
- **WHEN** a client writes a page with `redirect` and `data`
- **THEN** the system responds with status 400 and names `/data`

#### Scenario: Set whose default type requires fields
- **GIVEN** the active set's page type `default` requires a field `title`
- **WHEN** a client writes a page with `redirect` and without `data`
- **THEN** the system stores the page

#### Scenario: Redirect to a page
- **WHEN** a client writes a page with `redirect: { page: "<id of another page>" }`
- **THEN** the system stores the page and delivers it by id with that `redirect`

#### Scenario: Invalid redirect
- **WHEN** a client writes a page whose `redirect` names two targets, has `firstChild: false`, a `url` with another scheme, a `status` of 200 or an unknown property
- **THEN** the system responds with status 400 and names the location in `redirect`

### Requirement: Answer at the address of a redirect page
When a request path resolves to a page with `redirect`, the system SHALL answer with the page's `status`, or 307 without one, and a `Location` header, in HTML and JSON delivery alike, instead of rendering the page. `Location` SHALL be the path of the target page, or the `url`, with the request's query string appended.

#### Scenario: Shortcut to a page
- **GIVEN** a page at `/careers` with `redirect: { page: "<id of /careers/jobs>" }`
- **WHEN** a client requests `/careers?ref=menu`
- **THEN** the answer has status 307 and `Location: /careers/jobs?ref=menu`

#### Scenario: Permanent redirect to an address outside the site
- **GIVEN** a page at `/partner` with `redirect: { url: "https://partner.example.org/", status: 301 }`
- **WHEN** a client requests `/partner`
- **THEN** the answer has status 301 and `Location: https://partner.example.org/`

#### Scenario: JSON delivery
- **WHEN** a client requests the address of a redirect page and accepts only JSON
- **THEN** the answer is the same redirect

### Requirement: Finding the target
The system SHALL find the target when the request is answered. `firstChild` SHALL mean the first stored child page in the order of menus, including children kept out of menus. When the target page has `redirect` too, the system SHALL follow it, up to five steps in all.

#### Scenario: First child
- **GIVEN** a page at `/careers` with `redirect: { firstChild: true }` and the children `jobs` (position 2) and `about` (position 1)
- **WHEN** a client requests `/careers`
- **THEN** the answer redirects to `/careers/about`

#### Scenario: The target follows publishes
- **GIVEN** a page with `redirect: { firstChild: true }`
- **WHEN** a child with a lower position is published, and then its address is requested again
- **THEN** the answer redirects to the new first child

#### Scenario: Chain of redirect pages
- **GIVEN** `/a` redirects to `/b`, and `/b` redirects to `/c`, which has no `redirect`
- **WHEN** a client requests `/a`
- **THEN** the answer redirects to `/c`

### Requirement: Redirect pages without a reachable target
The system SHALL answer 404, with the redirect page as the context of the error answer, when its target page is not stored, when `firstChild` finds no child, when following the targets leads back to a page already passed, or when more than five steps would be needed.

#### Scenario: Missing target
- **GIVEN** a page whose `redirect` names a page that is not stored
- **WHEN** a client requests its address
- **THEN** the answer has status 404 in the context of that page

#### Scenario: Loop
- **GIVEN** `/a` redirects to `/b`, and `/b` redirects to `/a`
- **WHEN** a client requests `/a`
- **THEN** the answer has status 404

### Requirement: Pages below a redirect page
Path resolution SHALL continue below a redirect page as below any page: only a path that ends at the redirect page itself SHALL be answered with the redirect. Access by id SHALL deliver the stored page with its `redirect`.

#### Scenario: Page below a shortcut
- **GIVEN** a page at `/careers` with `redirect` and a page `ad` below it
- **WHEN** a client requests `/careers/ad`
- **THEN** the system delivers the page `ad`

#### Scenario: Access by id
- **WHEN** a client requests a redirect page through the API by its id
- **THEN** the system delivers the stored page with its `redirect`

### Requirement: Redirect pages in menus, selections and search
Menus, breadcrumbs and language menus SHALL treat a redirect page as any other page and give it its own path. Page selections by type SHALL NOT pick a redirect page; a selection that names it by id SHALL list it with its own path. The search index SHALL NOT hold a document for it.

#### Scenario: Menu entry
- **GIVEN** a page at `/careers` with `redirect` that is not hidden from menus
- **WHEN** a page with a tree menu is rendered
- **THEN** the menu has an entry for `/careers`, with its title and path `/careers`

#### Scenario: Selection of default pages
- **GIVEN** a redirect page below a page whose selection lists the child pages of type `default`
- **WHEN** that page is rendered
- **THEN** the selection does not list the redirect page

### Requirement: Caching of redirect answers
A redirect answer SHALL carry `Cache-Control` as a page answer of status 200 would: from the page's `cache.maxAge`, else from `CLIENT_CACHE_PAGE_MAX_AGE`, and `no-cache` when that is 0. Redirect answers SHALL NOT be kept in the page cache.

#### Scenario: Redirect without a lifetime
- **WHEN** a browser requests the address of a redirect page stored without `cache` and no caching setting is configured
- **THEN** the answer has `Cache-Control: no-cache`

#### Scenario: Not kept
- **WHEN** the address of a redirect page is requested twice with the page cache on
- **THEN** both answers have `X-Cache: MISS`
