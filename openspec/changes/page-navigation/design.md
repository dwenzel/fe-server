# Design

## Context

A Handlebars set renders a page by type (`TreeRenderer`, `DocumentRenderer`). Data available in every template comes from the shared data layer: templates are partials that lay their context over `@shared`. The page tree exists as `PagesMiddleware.pageTree()`; it is used only by the generic templates of Pug and Mustache sets.

A frontend bundle's menu templates differ in names and shape. One reads `menuOffCanvas.pages[]` with `title`, `link`, `lvl`, `active`, `current`, `children`, counting levels from 0; another reads `menuBreadcrumb.pages[]` with `title`, `link`, `current`. The bundle is deployed as built, so the set describes what its templates read, as type definitions do for slot bindings (`key`, `entryKey`, `entryData`).

A site examined for this change has about twenty sub-sites inside one page tree, each with its own main menu (starting at the sub-site's first page, two levels, at most five entries in the header) and a breadcrumb that starts at the sub-site. Its CMS also builds menus from folders it does not publish, from fixed lists of pages, and with entries for records shown on detail pages.

## Decisions

### Derived menus here, composed menus later
The server derives a menu from what it stores: the page tree, the order of siblings, the menu titles and flags. Everything a menu needs is then part of the published content, and a page published, moved or removed is right in every menu at once. A menu whose membership follows rules of the source (pages of an unpublished folder, a fallback folder, a fixed list, a record named by a URL parameter) cannot be derived without modelling those rules, which would couple the server to one source. Such menus are left to a later change in which the source publishes the menu as a list of page references; the server resolves titles and paths and marks the current page as here, so templates cannot tell the two apart.

### Sections
A page with `navigation.section: true` starts a section, such as a sub-site. The section of a page is the nearest page above or at it that starts a section; a page in no section belongs to the root. Menus can start at the section of the current page, so one declaration serves every sub-site. The root does not need the flag.

### Menus are declared in the manifest
```json
"menus": {
  "menuOffCanvas": { "kind": "tree", "start": "section", "depth": 4, "firstLevel": 0, "entries": "pages", "fields": { "path": "link", "level": "lvl" } },
  "menuTopics": { "kind": "tree", "start": "section", "depth": 1, "maxEntries": 5, "entries": "pages", "fields": { "path": "link" }, "entryData": { "subtitle": "data.subtitle" } },
  "menuBreadcrumb": { "kind": "breadcrumb", "start": "section", "entries": "pages", "fields": { "path": "link" } }
}
```
- The menu's name is the name templates find it under.
- `kind`: `tree` or `breadcrumb`.
- `start`: `root` (default), `section`, or the path of a page (`/about`). A tree lists the pages below the start page; a breadcrumb begins with the start page. A path that names no page gives an empty menu; the set is validated before content exists.
- `depth` (tree only): the number of levels, at least 1; default 1.
- `maxEntries` (tree only): at most this many entries on the first level; default no limit.
- `fromLevel` (breadcrumb only): leave out the entries above this level, counting the start page as level 0; default 0. With `start: root` and `fromLevel: 1` the breadcrumb leaves out the root.
- `firstLevel`: the number the first level carries in `level`, 0 or more; default 1.
- `entries`: if given, the menu is an object with the first-level list under this name; otherwise the menu is the list itself. Child entries are always a plain list, since a template for a submenu is typically rendered with the children as its context and iterates over them.
- `fields`: renames fields of an entry, on every level. The server's names are `title`, `path`, `level`, `active`, `current` and `children`, plus the keys of `entryData`.
- `entryData`: further values of the page in each entry, entry key to path: `id`, `type`, or `data` or `metadata` followed by property names, as for slot bindings. A value the page lacks is left out.

Alternative considered: a fixed `navigation` object with the server's names. Rejected because a bundle deployed as built would then need wrapper templates for every menu.

### An entry
- `title`: `navigation.title` of the page, else its metadata title, else its name.
- `path`: the URL path of the page, as page resolution uses it.
- `level`: `firstLevel` for the first level of a tree and for the first entry of a breadcrumb, counting down. A template that tests the level with `{{#if}}` skips level 0, so a set using `firstLevel: 0` checks how its templates use it.
- `active`: true for the current page and its ancestors.
- `current`: true for the current page only.
- `children` (tree only): the entries of the next level, while the depth allows; an empty list otherwise.

A flag that is false is left out, so `{{#if current}}` and `{{#if children}}` work as templates expect.

### Which pages, in which order
A tree lists the child pages of each level, without pages whose `navigation.hidden` is true and without the pages below them. Siblings are ordered by `navigation.position` ascending; pages without a position follow, in the order they were first stored. A breadcrumb lists every page from its start to the current page, hidden or not, since it states where the page is. If the current page is not below the start page, the breadcrumb is empty.

### Menus reach the templates as shared data
The menus of a page are computed once per request and added to the shared data of that render. Every template, however deeply nested, finds a menu under its name, and a value passed explicitly still wins. An item rendered by id has no current page and no section: its trees start at the root or the given path, without `active` or `current`, and its breadcrumb is empty.

### The `navigation` object of a page
An optional object with `title` (non-empty string), `hidden` (boolean), `position` (integer) and `section` (boolean). Other properties are rejected, so a misspelt name is noticed when publishing. It is stored with the page and delivered with it.

## Risks

- Computing menus reads the whole page tree for every rendered page. With the storage of the proof of concept this is acceptable for the sizes tried so far. A cache that is dropped on every write is the obvious next step if load tests show the cost.
- Whether a menu is derived or, after the later change, published is decided by the set's author and the source. Where both would work, the choice has to be documented in the project.
- Sources whose sub-sites are separate trees rather than sections of one tree are not covered by sections; they would be separate sites.
