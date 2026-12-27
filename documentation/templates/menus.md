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
- **`languages`**: the current page in every language it is published in, for a language switch. See [Language menus](#language-menus).

A menu name must not also be a name of shared data.

## Options

| Option | Kinds | Default | Meaning |
|---|---|---|---|
| `start` | tree, breadcrumb | `root` | `root`, `section`, or the path of a page such as `/about` |
| `depth` | tree | `1` | number of levels |
| `maxEntries` | tree, list | none | entries at most, on the first level |
| `minEntries` | all | none | entries the first level needs at least; with fewer, the menu counts as having none, see [Menus without entries](#menus-without-entries) |
| `fromLevel` | breadcrumb | `0` | level to begin at; the start page is level 0 |
| `firstLevel` | tree, breadcrumb | `1` | the `level` number of the first entries |
| `hidden` | breadcrumb | `show` | `show` lists pages marked hidden; `skip` leaves them out, see below |
| `list` | list | name of the menu | name of the published list |
| `entries` | all | none | wraps the first level in an object under this key |
| `fields` | all | none | renames fields of the entries on every level, e.g. `{ "path": "link" }` |
| `entryData` | all | none | further fields, each with a path to a value of the page: `id`, `type`, or `data` or `metadata` followed by property names |
| `values` | all, with `entries` | none | fixed values (texts, numbers, booleans) that the object wrapping the entries carries next to them, e.g. `{ "available": true }`; a name must differ from that in `entries` |

`section` is the nearest page at or above the current one that the source has marked as the start of a section, for example a sub-site. Without one, it is the root.

## Entries

| Field | Meaning |
|---|---|
| `title` | the page's navigation title, else its metadata title, else its name |
| `path` | the page's path, or the address of a link |
| `level` | level in the menu; not in lists or languages menus |
| `active` | the page is the current one or lies above it; not in languages menus |
| `current` | the page is the current one |
| `children` | tree only: the entries of the next level |
| `external` | lists only: the entry is a link to an address outside the site |
| `locale` | languages menus only: the page's locale, its own or that of the nearest page above it |
| `language` | languages menus only: the language of `locale`, its primary subtag in lower case (`de` for `de-DE`, `pt` for `pt_BR`) |

Flags that are false are left out.

## Which pages appear

Pages appear in the order of their navigation position; pages without one follow in the order they were first stored. Hidden pages are left out of trees together with everything below them, but appear in breadcrumbs. A breadcrumb with `hidden: skip` leaves out every hidden page on its line, the current page included, as many content management systems do; the pages below a hidden page stay. `start` and `fromLevel` count the levels of the page tree before hidden pages are left out, `level` numbers the entries that are shown, and when the current page is hidden, no entry is marked `current`. [Navigation of a page](/publishers/pages#navigation) describes what a source publishes for this.

A list menu shows the list of the nearest page at or above the current page. A list on the root applies to the whole site, and a list on a section page replaces it there. References to pages that are not stored are left out.

## Menus without entries

A menu with `entries` that has none is `null`, so `{{#if menu}}` draws nothing. A menu without `entries` is then an empty list.

With `minEntries`, a menu that has fewer entries on its first level counts as a menu without entries. `minEntries: 2` leaves out a breadcrumb that would show the start page alone, or a language switch of a page that has no translation. Entries are counted after `maxEntries`. The fixed `values` of a wrapped menu are only there when the menu is.

An item rendered by its own address has no current page: its trees carry no marks, its breadcrumbs are empty, and its lists are those of the root.

## Language menus

A `languages` menu lists the translation group of the current page: the page in the default language and every page published as its translation (`translationOf`, see [Languages](/publishers/pages#languages)). It takes only `entries`, `minEntries`, `values`, `fields` and `entryData`. Each entry has `title`, `path`, `locale`, `language` and, for the page being rendered, `current`.

```yaml
menus:
  languageSwitch:
    kind: languages
    fields:
      locale: hreflang
```

```handlebars
{{#if languageSwitch.[1]}}
  <ul class="language-switch">
    {{#each languageSwitch}}
      <li><a href="{{path}}" hreflang="{{hreflang}}" lang="{{hreflang}}"{{#if current}} aria-current="page"{{/if}}>{{hreflang}}</a></li>
    {{/each}}
  </ul>
{{/if}}
```

The test `languageSwitch.[1]` draws the switch only when there is a second language. The same entries serve `<link rel="alternate" hreflang="…">` elements in the document head.

### A switch in another shape

Templates taken unchanged from a frontend build often expect the switch in a shape of their own, for example a flag `available` that is true only with more than one language, and per entry `link`, `hreflang`, `active` and a two-letter `twoLetterIsoCode`. Wrap the entries, require two of them, add the flag as a fixed value and rename the fields:

```yaml
menus:
  languageSwitch:
    kind: languages
    entries: languages
    minEntries: 2
    values: { available: true }
    fields: { path: link, locale: hreflang, current: active, language: twoLetterIsoCode }
```

```handlebars
{{#if languageSwitch.available}}
  <ul class="language-switch">
    {{#each languageSwitch.languages}}
      <li><a href="{{link}}" hreflang="{{hreflang}}"{{#if active}} aria-current="true"{{/if}}>{{twoLetterIsoCode}}</a></li>
    {{/each}}
  </ul>
{{/if}}
```

On a page without a translation the menu is `null`, so the switch is not drawn. Menus are shared values: a partial rendered with `render`, such as a header with data of its own, finds the menu under its name as long as its own data has no value of that name.

The entries are ordered by the site's locales (`LOCALES`), else by locale name. A page whose translation is not published yet lists only itself; a translation appears in the menus of its group as soon as it is published, without republishing the other pages. Pages that cannot be reached by a path are left out. A translation of a translation is not followed: every translation should name the same original.
