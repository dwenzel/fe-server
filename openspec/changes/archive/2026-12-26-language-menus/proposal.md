## Why

A site with more than one language needs a language switch: from a page to the same page in the other languages. The server stores pages of several locales but does not know which pages are translations of each other, so a set cannot draw a switch, and `hreflang` links cannot be written. Content sources know the relation (a CMS keeps it per record) and can send it with each page.

## What Changes

- A page MAY name the page it translates: `translationOf` holds the id of that page. A page and the pages that name it form one translation group. The referenced page does not need to be stored yet.
- A new menu kind `languages` in the manifest: its entries are the pages of the current page's group that are stored, one per page, each with title, path, locale and a mark for the current page. Entry fields can be renamed and further values added, as for the other menus.
- The order of the entries follows the site's configured locales, else the locale names.
- The menu follows publications: publishing, moving or removing a page of a group reaches the language menus of the other pages of the group, and the page cache removes the cached pages it affects.
- The stored `translationOf` is delivered with the page as JSON.

Content sources that send no `translationOf` see no change. The publisher side (sending `translationOf` for translations) and the set's switch are separate changes in those projects.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `content-pages`: a new optional page property `translationOf` and its validation.
- `template-deployment`: the manifest accepts the menu kind `languages` with its options.
- `template-rendering`: entries of a language menu, and that the menus follow publications of translations.
- `page-cache`: publications of a translation remove the cached pages of its group.

## Impact

- `src/middleware/pages.js`: validation of `translationOf` (a page id, not the page's own id).
- `src/services/templates/page-tree-cache.js`: keeps `translationOf` and the effective locale with each page, so the menu is computed without reading the stored pages.
- `src/services/templates/menus.js`: the kind `languages`.
- `src/services/cache/change-tags.js`: tags for translation groups.
- Storage: no new table; `translationOf` is part of the page document. SQLite may need an index if groups are looked up by the stored value.
- OpenAPI document, documentation of pages and menus, CHANGELOG.
