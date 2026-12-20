# Proposal

## Why

`page-navigation` derives menus from the page tree. Some menus do not follow the tree: a source composes them by its own rules, such as a footer or meta menu of the pages an editor keeps in a folder, or a short list of chosen pages. Their pages are often kept out of the tree menus, and a sub-site may have a footer of its own while the others share one. Today a source could only publish such a menu as finished shared data: then no entry is marked as the current page, a link goes stale when its page moves until the menu is published again, and shared data has no variant per section.

## What Changes

- A page can carry **menu lists** in its `navigation`: named lists of entries, each a reference to a page or a link to an address outside the site, optionally with further values for the entry.
- The set's manifest can declare menus of a third kind, **list**, naming the list it shows.
- When a page is rendered, a list menu takes its entries from the nearest page at or above the current page that carries a list of that name. A list on the root applies to the whole site; a list on a page that starts a section, or on the root of a language branch, applies below it. Without such a page the menu is empty.
- The server resolves each page reference to the page's title and path and marks the current page and the pages on its way, like a derived menu. A reference to a page that is not stored, or cannot be reached, is left out. A page kept out of tree menus is still listed.
- A list menu shapes its entries like the other kinds: field names, wrapping of its entries, further values of the referenced pages.

Not part of this change:
- A language switch (still explored separately).
- Merging lists from several pages; the nearest list replaces those above it.

## Capabilities

### Modified Capabilities

- `content-pages`: menu lists in the `navigation` object of a page.
- `template-deployment`: menus of the kind `list` in the manifest.
- `template-rendering`: list menus in the templates of a page.

## Impact

- `spec/feServerAPI.yaml`: `navigation.menus` on Page.
- `src/middleware/pages.js`: validating menu lists.
- `src/services/templates/menus.js`: the kind `list`, its check and its entries.
- Example set, README.
- A source publishes the lists with the pages that carry them; for the TYPO3 adapter, the pages of a footer or meta folder become a list on the site root or the section page. That is done in its own repository.
