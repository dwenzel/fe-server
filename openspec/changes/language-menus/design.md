## Context

See proposal.md for the motivation. Menus are computed from the page tree cache (`src/services/templates/page-tree-cache.js`), which holds `id`, `parent`, `slug`, `isRoot`, `name` and `navigation` of every page and is refreshed on publications, so menus need no store reads (template-rendering, "Menus follow the stored pages"). The page cache removes cached pages by change tags (`src/services/cache/change-tags.js`). The publisher gives each translation its own page id and places it in the language branch (`/en/...`), but sends no relation to the original.

## Goals / Non-Goals

**Goals:**
- A language switch and `hreflang` data from one relation the content source already has.
- No store reads per request, and correct cache removal, as for the other menus.

**Non-Goals:**
- Fallbacks for missing translations (link to the language's start page, greyed-out entries). The set decides from the entries it gets; a later option can add a fallback if sets need it.
- Translating items or shared documents: those already carry their locale.
- Writing `<link rel="alternate" hreflang>` by the server: the shell of the set writes it from the menu.

## Decisions

**`translationOf` on the translation, not a map on every page.** Each translation names its original; the group is the original plus every page naming it. Alternative: every page carries a map locale → id. Rejected: publishing a new translation would then require republishing all other pages of the group, and the maps could contradict each other. With `translationOf`, a new translation joins the group on its own publication. A translation of a translation (A ← B ← C) is not followed: C's group is B's group only if B names nothing; the publisher always names the default-language page, so chains do not occur. Validation does not reject chains, since the named page may not be stored yet.

**Group lookup from the page tree cache.** The cache keeps `translationOf` and the page's own `locale` with each page and builds an index original id → translation ids on load and on each change. The effective locale is resolved through ancestors in the cached tree, as the locale rule of content-pages states. The language menu is then a lookup of the group and the path of each member, without store reads.

**Menu kind `languages`.** Reuses the declaration, field renaming and further values of the other menus (`menus.js`). Its entry fields are those of a menu entry plus `locale`; it has no `start`, `depth`, `maxEntries` or `list`. Order: position of the locale in the site's `LOCALES` setting, else locale name; pages with the same locale keep the order of their paths.

**Cache tags per group.** A page rendered with a languages menu gets the tag of its group (the original's id). A republication that changes a page's `translationOf` emits the tags of the old and the new group. Creating or removing a page and changing its parent, slug or locale already clear the whole cache ("Writes clear the cache"), so they need no group tags. The written page itself is removed by the same rule.

## Risks / Trade-offs

- [A page in a group whose original is not stored: the group exists without its original] → The menu lists the stored members only; when the original arrives, the group's tag is emitted and the cached members are removed.
- [Two pages of one group with the same locale, e.g. after a move in the CMS] → Both are listed; this shows the data as sent. The publisher's own rules prevent it.
- [Page tree cache memory grows by one id and one locale per page] → Small compared with the cached page bodies.

## Migration Plan

Additive. Without `translationOf`, a languages menu lists only the current page. After the merge: the publisher sends `translationOf` for translations (fortlet-publisher change), the test project's set declares a languages menu and draws the switch, and the English pages are republished.
