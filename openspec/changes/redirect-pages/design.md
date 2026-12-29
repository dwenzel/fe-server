# Design

## Context

- A page must have its parent on the server, and the publisher publishes only pages that render content. A CMS page that only forwards (a TYPO3 shortcut, or a link to an external address) is skipped, and with it every page below it.
- Path resolution (`slugResolver`, `repository.resolveNearest`) sets `req.resolvedPage` for a complete match. `pagesRouter.renderResolvedPage` renders it, with `markPageResponse` for the page cache and the client cache.
- The page tree for menus (`MenuTree` through `pageTreeCache.tree()`) already knows every page's path (`assignPaths`) and orders children by `navigation.position`, then by storage order (`menus.js`).
- The page cache keeps only answers of status 200, and the client cache middleware sets `Cache-Control` only for marked answers of status 200.

## Goals / Non-Goals

**Goals:**
- A source can publish a forwarding page as a page, so the pages below it can follow.
- The contract describes the behaviour (forward to a page, to the first child, to an address), not the CMS's page kinds.
- The target is resolved at delivery, so it never goes stale after publishes.

**Non-Goals:**
- Redirects for addresses without a page (old URLs, moved pages); a separate redirect list could come later.
- Menu entries that link straight to the target. The redirect page's own path works and needs no extra rules for menus.
- Random-child or parent targets, which TYPO3 also offers. A source can send the parent's id as `page`; a random child is not worth the behaviour.

## Decisions

**A page property, not a page type, and no content.** `redirect` sits beside `navigation` and `cache`. A redirect page carries no type, data or slots and is not validated against `default`: a set whose `default` type requires fields would otherwise refuse it, and content that is never rendered has no use. A type would need a definition in every set and would mix content types with delivery behaviour. This matches the publisher's proposal (fortlet-publisher, publish-shortcuts), which sends shortcut pages without type, data and slots.

**Targets by id and by rule, resolved at delivery.** `page` names an id, so the target's address can change without republishing the redirect page; this is all the publisher's first step needs. `firstChild` covers the most common shortcut mode without the source having to republish the shortcut whenever the first subpage changes, and `url` covers CMS pages that link to an external address. Both are optional for a source. The router finds the target in the page tree that menus already use, so a redirect costs no further database read.

**307 by default.** TYPO3 answers shortcuts with 307 by default. 301 and 308 are allowed for sources that know a forward is permanent, but browsers keep permanent redirects, so the default stays temporary.

**The same answer for HTML and JSON.** A client that asks for JSON at the address gets the redirect too. A client that needs the stored page asks by id.

**404 for a missing target, at the redirect page.** A target that is not stored, an empty `firstChild`, a loop or a long chain answers 404 with the redirect page as context. Answering with the redirect page's own content instead would show an empty page. A 500 would report a content problem as a server fault.

**Menus use the page's own path.** A menu entry for a redirect page carries its title and its own path. Following the redirect costs one extra request, but menu building stays independent of targets, `active` marking of ancestors keeps working, and the page tree cache needs no new dependencies.

**Not kept in the page cache.** The answer is computed from the page tree in memory, so keeping it gains little. Leaving it out also avoids tracking the target's position and path as dependencies.

## Risks / Trade-offs

- [A permanent status chosen by mistake stays in browsers] → The default is 307; the publisher documentation recommends 301/308 only when the source states it.
- [A redirect page of an indexed type would show up in search results with no content] → Redirect pages are left out of the index; a document built before is removed when `redirect` is added.
- [A page without type counts as `default` elsewhere, so lists of `default` pages could show redirect pages] → Selections by type leave redirect pages out explicitly; only a selection that names one by id lists it.

## Migration Plan

No migration. Pages without `redirect` behave as before. After release, fortlet-publisher publishes shortcut pages with `redirect`, and the pages below them on its next publish.

## Open Questions

None.
