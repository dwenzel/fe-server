# Design

## Context

`page-navigation` added menus of the kinds `tree` and `breadcrumb`, computed per rendered page from the page tree and handed to every template as shared data. A TYPO3 site composes other menus by rules the server cannot see: a footer and a meta menu list the pages in a folder; a sub-site names its own footer folder and falls back to the default one when it is empty; an accessibility menu names two pages and marks each with a flag. The pages in such folders are published below the nearest page above them and hidden from tree menus. A bundle's templates read these menus in the same shape as the derived ones (`{ pages: [{ title, link, current }] }`).

## Goals / Non-Goals

**Goals:**
- A source can publish a composed menu as a list of page references and links.
- The server resolves references to titles and current paths and marks the current page, so a moved page needs no new publication of the menu.
- A menu can differ per section and per language branch, with a site-wide default.

**Non-Goals:**
- A language switch.
- Merging lists, ordering rules or limits other than the list's own order and `maxEntries`.

## Decisions

### Lists live on pages and are inherited down the tree

A page carries its lists in `navigation.menus`, by name:

```json
"navigation": {
  "section": true,
  "menus": {
    "footer": [
      { "page": "3f1c…" },
      { "page": "9a07…", "values": { "isSignLanguage": true } },
      { "page": "c2d4…", "title": "Press" },
      { "url": "https://example.org/press", "title": "Press" }
    ]
  }
}
```

A list menu takes the list of the nearest page at or above the current page that carries one of its name. The root's list is the default; a section page or the root of a language branch overrides it for the pages below. This mirrors the footer of a sub-site that falls back to the default footer, and gives each language branch its own lists without a locale on the list. An empty list is a menu without entries, not a fall back to the list above. An item rendered by its id has no current page and gets the root's list.

Alternatives considered:
- Lists as shared documents: shared data has a locale but no section, and changing it to have one would duplicate what the tree already expresses.
- A separate endpoint for lists with a scope page: one more kind of document with its own lifecycle; a list belongs to the page it applies below, and is published with it.

### Entries: page references and links

- `{ "page": id }` names a page. The entry gets the page's title (the entry's own `title`, else the page's menu title, else its metadata title, else its name), its path, and `active` / `current` as in a tree. A page kept out of tree menus (`hidden`) is listed: a footer page is usually hidden from the main menu. A reference to a page that is not stored or has no path is left out, so pages can be published in any order and a removed page disappears from the menu.
- A page reference may state its own `title`. In TYPO3, footer and meta folders mostly hold shortcut pages that point to another page and show their own title (a "Press" shortcut to the page "Press area"); the source sends the target with the shortcut's title, since shortcuts are not published.
- `{ "url": address, "title": text }` is a link outside the site. The entry gets the title, the address as `path`, and `external: true`.
- `values` (optional, an object) adds further values to the entry, such as a flag the template uses for an icon. `entryData` of the menu adds values of a referenced page, as for the other kinds.

The server's field names of a list entry are `title`, `path`, `active`, `current` and `external`, plus the keys of `entryData`; `fields` renames them. Keys of `values` are taken as they are and must not collide with the server's names.

### Manifest

```json
"menuFooter": { "kind": "list", "list": "footer", "entries": "pages", "fields": { "path": "link" } }
```

`list` names the list (default: the menu's name). `maxEntries`, `entries`, `fields` and `entryData` apply as for a tree; `start`, `depth`, `firstLevel` and `fromLevel` do not.

### A wrapped menu without entries is null

Templates test a menu before drawing it, such as `{{#if menuMeta}}{{render '@menu-meta' menuMeta}}{{/if}}`. A menu that wraps its entries (`entries: "pages"`) is an object, and Handlebars counts an object as true even when the list in it is empty, so an empty meta menu would still draw its `<nav>`. TYPO3 draws nothing for an empty meta menu. A menu of any kind that wraps its entries and has none is therefore delivered as `null`; an unwrapped menu stays an empty list, which Handlebars already counts as false. This changes what `page-navigation` delivers for an empty wrapped tree or breadcrumb, which bundles test in the same way.

### Validation

A page's `navigation.menus` is an object of non-empty names and lists; an entry has either a `page` (an id, optionally with a `title`) or a `url` and a `title` (non-empty strings), and optionally `values` (an object whose keys are not a field name of the server). Every violation is reported with its location, as for other page properties. Whether a referenced page exists is not checked on writing.

## Risks / Trade-offs

- [A list is republished with its page] → Changing the footer means publishing the root page again. Pages are replaced as a whole, so the source sends the page with its slots; for a root page that is a single document.
- [Lists are not merged] → A sub-site that wants the default footer plus one entry has to carry the whole list.
- [External addresses are not checked] → The server stores what the source sends; templates escape it as any other value.
