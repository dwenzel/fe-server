## Context

Breadcrumb entries are built in `src/services/templates/menus.js` (`breadcrumbEntries`): the line of pages from the root to the current page is cut at the start page and at `fromLevel`, and each page becomes an entry with `level` and `current`. Trees already leave out pages with `navigation.hidden === true`, together with the pages below them. The page cache records what menus read; a change of a page's navigation, including the hidden flag, removes the cached pages whose menus show or would show it.

## Goals / Non-Goals

**Goals:**
- A set can make its breadcrumbs match a source that leaves hidden pages out.
- Existing sets keep their breadcrumbs.

**Non-Goals:**
- Leaving out pages for other reasons (page kinds such as folders or spacers): the content source decides whether such pages are published and marks them hidden if they should not show.
- Changing trees or list menus.

## Decisions

**An option, not a new default.** Showing hidden pages in breadcrumbs is documented behaviour; sets may rely on it. `hidden: skip` is opt-in. Alternative: a new default `skip`, rejected as a silent change for existing sets.

**Skip anywhere on the line, the current page included.** This is how the rootline menu of TYPO3 behaves (`AbstractMenuContentObject::filterMenuPages` drops `nav_hide` pages for every rootline item). Alternative: only the current page, or only pages above it; rejected because it would still differ from such sources on every page below a hidden page.

**Skipping after cutting.** The start page and `fromLevel` select the part of the line by the levels of the page tree, as today; hidden pages are then left out of that part. So `fromLevel: 1` means the same pages with and without the option. `level` numbers the shown entries consecutively from `firstLevel`, so templates that indent by `level` get no gaps.

**No current mark on a skipped current page.** The entry is gone; marking the last shown entry as current would claim a page that is not the one rendered.

**Option name and values.** `hidden: show | skip` reads as what happens to hidden pages and leaves room for further values. A boolean (`skipHidden: true`) was considered; the named values are clearer in YAML and JSON alike.

## Risks / Trade-offs

- [A set skips hidden pages and a source hides a page that should show in breadcrumbs] → The option is per menu; a set can declare two breadcrumbs, one with each value.
