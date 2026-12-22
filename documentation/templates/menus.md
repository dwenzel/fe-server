# Menus

The manifest declares the menus of a site. For each page it renders, the server derives them from the page tree and passes them to every template under their names.

```json
"menus": {
  "mainMenu": { "kind": "tree", "depth": 2, "maxEntries": 5 },
  "sectionMenu": { "kind": "tree", "start": "section" },
  "breadcrumb": { "kind": "breadcrumb", "fromLevel": 1 },
  "footerMenu": { "kind": "list", "list": "footer" }
}
```

```handlebars
<ul>
  {{#each mainMenu}}
    <li{{#if active}} class="active"{{/if}}><a href="{{path}}"{{#if current}} aria-current="page"{{/if}}>{{title}}</a></li>
  {{/each}}
</ul>
```

## Kinds

- **`tree`**: the pages below a start page, to a depth.
- **`breadcrumb`**: the pages from a start page down to the current page.
- **`list`**: chosen pages and links the source publishes, such as a footer or meta menu.

A menu name must not also be a name of shared data.

## Options

| Option | Kinds | Default | Meaning |
|---|---|---|---|
| `start` | tree, breadcrumb | `root` | `root`, `section`, or the path of a page such as `/about` |
| `depth` | tree | `1` | number of levels |
| `maxEntries` | tree, list | none | entries at most, on the first level |
| `fromLevel` | breadcrumb | `0` | level to begin at; the start page is level 0 |
| `firstLevel` | tree, breadcrumb | `1` | the `level` number of the first entries |
| `list` | list | name of the menu | name of the published list |
| `entries` | all | none | wraps the first level in an object under this key |
| `fields` | all | none | renames fields of the entries on every level, e.g. `{ "path": "link" }` |
| `entryData` | all | none | further fields, each with a path to a value of the page: `id`, `type`, or `data` or `metadata` followed by property names |

`section` is the nearest page at or above the current one that the source has marked as the start of a section, for example a sub-site. Without one, it is the root.

## Entries

| Field | Meaning |
|---|---|
| `title` | the page's navigation title, else its metadata title, else its name |
| `path` | the page's path, or the address of a link |
| `level` | level in the menu; not in lists |
| `active` | the page is the current one or lies above it |
| `current` | the page is the current one |
| `children` | tree only: the entries of the next level |
| `external` | lists only: the entry is a link to an address outside the site |

Flags that are false are left out.

## Which pages appear

Pages appear in the order of their navigation position; pages without one follow in the order they were first stored. Hidden pages are left out of trees together with everything below them, but appear in breadcrumbs. [Navigation of a page](/publishers/pages#navigation) describes what a source publishes for this.

A list menu shows the list of the nearest page at or above the current page. A list on the root applies to the whole site, and a list on a section page replaces it there. References to pages that are not stored are left out.

## Menus without entries

A menu with `entries` that has none is `null`, so `{{#if menu}}` draws nothing. A menu without `entries` is then an empty list.

An item rendered by its own address has no current page: its trees carry no marks, its breadcrumbs are empty, and its lists are those of the root.
