# Design

## Context

A Handlebars set renders a page by type (`TreeRenderer`, `DocumentRenderer`). Data available in every template comes from the shared data layer: templates are partials that lay their context over `@shared`. The page tree exists as `PagesMiddleware.pageTree()`; it is used only by the generic templates of Pug and Mustache sets.

A frontend bundle's menu templates differ in names and shape. One reads `menuOffCanvas.pages[]` with `title`, `link`, `lvl`, `active`, `current`, `children`; another reads `menuBreadcrumb.pages[]` with `title`, `link`, `current`. The bundle is deployed as built, so the set describes what its templates read, as type definitions do for slot bindings (`key`, `entryKey`, `entryData`).

## Decisions

### Menus are declared in the manifest
```json
"menus": {
  "menuOffCanvas": { "kind": "tree", "start": "/", "depth": 2, "entries": "pages", "fields": { "path": "link", "level": "lvl" } },
  "menuBreadcrumb": { "kind": "breadcrumb", "entries": "pages", "fields": { "path": "link" } }
}
```
- The menu's name is the name templates find it under.
- `kind`: `tree` (pages below a start page) or `breadcrumb` (the pages from the root to the current page).
- `start` (tree only): the path of the page whose children form the first level; default `/`, the root.
- `depth` (tree only): the number of levels, at least 1; default 1.
- `firstLevel`: the number of the first level, 0 or more; default 1. Bundles that style levels from `lvl0` set it to 0.
- `includeRoot` (breadcrumb only): whether the root page is the first entry; default true. A CMS that leaves the start page out of its breadcrumb sets it to false.
- `entries`: if given, the menu is an object with the list under this name; otherwise the menu is the list itself. It applies to the first level only: `children` is always a plain list, since a template for a submenu is typically rendered with the children as its context and iterates over them.
- `fields`: renames the fields of an entry, on every level. The server's names are `title`, `path`, `level`, `active`, `current` and `children`. A field not named keeps the server's name.

Alternative considered: a fixed `navigation` object with the server's names. Rejected because a bundle deployed as built would then need wrapper templates for every menu.

### An entry
- `title`: `navigation.title` of the page, else its metadata title, else its name.
- `path`: the URL path of the page, as page resolution uses it.
- `level`: the number of the entry's level, starting at `firstLevel` (default 1) for the first level of a tree, counting down from the start page, and for the first entry of a breadcrumb. A template that tests the level with `{{#if}}` skips level 0, so a set using `firstLevel: 0` checks how its templates use it.
- `active`: true for the current page and its ancestors.
- `current`: true for the current page only.
- `children` (tree only): the entries of the next level, while the depth allows; an empty list otherwise.

A flag that is false is left out, so `{{#if current}}` and `{{#if children}}` work as templates expect.

### Which pages, in which order
A tree lists the child pages of each level, without pages whose `navigation.hidden` is true and without the pages below them. Siblings are ordered by `navigation.position` ascending; pages without a position follow, in the order they were first stored. A breadcrumb lists every page from the root (or, with `includeRoot: false`, from the level below it) to the current page, hidden or not, since it states where the page is.

### Menus reach the templates as shared data
The menus of a page are computed once per request and added to the shared data of that render. Every template, however deeply nested, finds a menu under its name, and a value passed explicitly still wins. An item rendered by id has no current page; its trees have no `active` or `current` entries and its breadcrumb is empty.

### The `navigation` object of a page
An optional object with `title` (non-empty string), `hidden` (boolean) and `position` (integer). Other properties are rejected, so a misspelt name is noticed when publishing. It is stored with the page and delivered with it.

## Risks

- Computing menus reads the whole page tree for every rendered page. With the JSON and SQLite storage of the proof of concept this is acceptable for the sizes tried so far. A cache that is dropped on every write is the obvious next step if load tests show the cost.
- A start path that names no page gives an empty tree, not an error: the set is validated before content exists.
