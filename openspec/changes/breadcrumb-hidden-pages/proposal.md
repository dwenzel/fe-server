## Why

A breadcrumb lists every page from its start down to the current page, including pages marked hidden in navigation. Content management systems commonly leave hidden pages out of a breadcrumb: TYPO3's rootline menu, for instance, drops pages hidden in menus anywhere on the line, the current page included. A site that moves from such a system to the server shows different breadcrumbs on every page below a hidden page, such as pages below a hidden folder of publications or a hidden year page. A set cannot change this, because the menu entries are built by the server.

## What Changes

- A new option of breadcrumb menus, `hidden`: `show` (default, as today) or `skip`. With `skip`, the breadcrumb leaves out every page marked hidden in its navigation properties, wherever it is on the line, the current page included.
- Pages below a skipped page stay in the breadcrumb, with their paths as before.
- `fromLevel` still counts the levels of the page tree; `level` numbers the entries that are shown, from `firstLevel` on.
- When the current page is hidden and skipped, no entry is marked current.
- The option is checked like the other menu options: only for breadcrumbs, only `show` or `skip`.

Sets that do not state the option see no change.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `template-deployment`: the manifest accepts the breadcrumb option `hidden` and refuses other values and other kinds.
- `template-rendering`: a new requirement for breadcrumbs with `hidden: skip`.

## Impact

- `src/services/templates/menus.js`: the option, its check, and the breadcrumb entries.
- Unit tests in `tests/unit/services/templates/menus.test.js`; a functional test with the example set.
- `documentation/templates/menus.md`: the option and the text on hidden pages.
- The page cache needs no change: a change of a page's hidden flag already removes the cached pages whose breadcrumbs show it or would show it.
- CHANGELOG.
