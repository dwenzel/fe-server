# Proposal

## Why

A CMS often has pages that only forward to another page, such as `/careers` forwarding to its first subpage. TYPO3 calls them shortcuts. They have pages of their own below them. Fortlet cannot store such a page, so a source has nothing to publish for it. And because a page needs its parent on the server, every page below a forwarding page stays unpublished, such as the job detail page of board #677. A redirect page closes that gap without leaking the CMS's page kinds into the contract.

## What Changes

- A page MAY carry `redirect`: exactly one target, plus an optional `status`.
  - `page`: the id of a stored page.
  - `firstChild: true`: the first of its child pages in menu order.
  - `url`: an absolute `http` or `https` address outside the site.
  - `status`: one of 301, 302, 303, 307 and 308; default 307, as TYPO3 answers for shortcuts.
- At its own address, a redirect page answers with that status and a `Location` header, in HTML and JSON delivery alike:
  - a stored target: the path of the target page;
  - an external target: its address;
  - the request's query string is kept.
- A target page that is itself a redirect page is followed, up to five steps. Without a reachable target the redirect page answers 404 with itself as the context of the error answer: the target is not stored, it has no child, there is a loop, or there are more than five steps. The target is found at delivery, so it follows every publish.
- A redirect page has no content of its own: it carries no `type`, `data` or `slots`, and is not validated against the type `default`. Navigation, locale, translations and lifetime apply as for other pages. Pages below it resolve as usual; access by id delivers it with `redirect`.
- Menus, breadcrumbs and language menus list a redirect page like other pages, with its own path. Page selections by type leave it out; one that names it by id lists it. The search index leaves it out.
- Redirect answers carry `Cache-Control` from the page's lifetime as page answers do (`no-cache` without one), and are not kept in the page cache.
- Documentation (publishers: pages), OpenAPI document, CHANGELOG. Generic; nothing specific to a client.

Not part of this change: the publisher side (fortlet-publisher maps CMS shortcuts and external link pages to `redirect`, under its own OpenSpec), redirects for addresses that hold no page (moved pages, old URLs), and menu entries that link straight to the target.

## Capabilities

### New Capabilities
- `redirect-pages`: the `redirect` property of a page, that a redirect page has no content of its own, how it answers at its address, how its target is found, and how menus, selections, search and caches treat it.

### Modified Capabilities
- `search-index`: pages with `redirect` are not indexed.

## Impact

- Code:
  - `src/middleware/pages.js`: check and store `redirect`; no type, data or slots on redirect pages.
  - `src/services/content/selections.js`: selections by type leave redirect pages out.
  - `src/routers/pagesRouter.js`: the redirect answer, with the target found through the page tree.
  - `src/services/templates/page-tree-cache.js` or `menus.js`: paths and the first child in menu order, reused for the target.
  - the search document builder: leave redirect pages out.
  - `src/middleware/clientCache.js`: `Cache-Control` for redirect answers.
- API: `spec/feServerAPI.yaml` (the Page schema gets `redirect`).
- Documentation: `documentation/publishers/pages.md` (new section), CHANGELOG.
- Downstream: fortlet-publisher publishes CMS shortcut pages (and external link pages) as redirect pages, so the pages below them can be published.
