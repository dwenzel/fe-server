# Search

A template set decides what the [full text search](/operators/search) finds: its manifest names the page and item types that are indexed, the fields that go into the index, the filters a search may use, and the page type of results pages. The operator chooses the engine.

## The search section

```json
"search": {
  "results": "search-results",
  "filters": ["category"],
  "pages": {
    "default": { "fields": { "description": "summary" } },
    "article": {
      "fields": { "teaser.text": "summary", "category": "category", "date": "date" },
      "returned": ["date", "author"],
      "files": ["downloads.file"]
    }
  },
  "items": {
    "text": { "fields": { "headline": "text", "bodytext": "text" } },
    "news": { "fields": { "text": "text", "date": "date", "image": "image" }, "returned": ["date"] }
  }
}
```

| Entry | Meaning |
|---|---|
| `results` | page type of [results pages](#results-pages); optional |
| `filters` | names of filter fields a search may use besides type and section; optional |
| `pages` | page types whose pages are found, by type name |
| `items` | item types whose text is indexed, by type name |

Per type:

| Entry | Meaning |
|---|---|
| `fields` | field path → index field the field fills |
| `returned` | field paths whose values are returned with each hit, for the results template |
| `files` | field paths that hold the address of an [uploaded file](/operators/files#uploaded-files); the file is found with its text |

A field path is a dotted path within the data of the page or item, such as `teaser.text`. A path that passes a list applies to each of its entries.

The index fields are `title`, `text`, `summary`, `date`, `image` and the names in `filters`. Several fields may fill `text`; their values are joined. Each other index field is filled by one field of a type. Rich text is reduced to its visible text, without markup.

A set is not activated if its search section names a type the set does not have, a field its type does not define, an index field that does not exist, or a filter with a reserved name (an index field, `id`, `kind`, `type`, `locale`, `address`, `section`, `q`, `page` or `size`). Each problem is reported.

## What is found

- **Pages** of the types in `pages`. A page is found at its address and in its effective locale. Its title is the mapped `title`, else its metadata title, else its name; its summary is the mapped `summary`, else its metadata description. Its section is the nearest page, the page itself included, that starts a section.
- **Items in a page.** The mapped fields of the items in a page's slots, at any depth, whose types are in `items`, go into the text of the page. Shared data and items a page only refers to are not part of it.
- **Independent items** of the types in `items` are found on their own. They have no address and no locale, so they are found in every locale. Their title falls back to their name.
- **Files** named in `files` fields are found with their text where the engine extracts it, with the address of the file, and with the pages and items that list them. A file listed only in one locale or section is found there.

A change of a page's address, parent or locale also updates its descendants. Only published content is found; removed content leaves the index.

## Results pages

A page of the `results` type is rendered with the hits of the query in its address, in its own locale. Its templates, the shell and the templates of its items receive `search`:

| Value | Meaning |
|---|---|
| `q` | the search text; empty without a query |
| `filters`, `type`, `section` | the filters of the query |
| `locale` | the locale searched in: the page's own |
| `hits` | the hits of the current page, see below |
| `total` | number of all hits |
| `counts` | hits per value: `counts.type`, `counts.<filter>` |
| `page`, `size`, `pages` | current page from 1, hits per page, number of pages |
| `previous`, `next` | numbers of the neighbouring pages, or null |
| `links.previous`, `links.next` | their query strings, such as `?q=wind&page=2`, encoded; or null |
| `problem` | the message for a query the server rejects, such as a page size above the limit |
| `unavailable` | true while search is off or the engine does not answer |

A hit has `kind` (`page`, `item` or `file`), `id`, `type`, `address` (null for independent items), `title`, `snippet`, `summary`, `date` and `image` where filled, `fields` with the returned values, and for files `referrers`: the pages and items that list the file, with `key`, `address` and `title`.

The snippet is HTML: the text escaped, the found words in `<mark>`. Write it with three braces, `{{{snippet}}}`. Everything else is text.

`fields` is keyed by the paths named in `returned`, dots included, so a nested path is read with `lookup`:

```handlebars
{{#if (lookup fields "teaser.docType")}}<span>{{lookup fields "teaser.docType"}}</span>{{/if}}
```

The query parameters of a results page are `q`, `type`, `section`, the filter names, `page` and `size`, as on the [API](/reference/api#search). Other parameters, such as those of campaign tracking, are ignored. A results page with a query in its address is not cached.

```handlebars
<form method="get" role="search">
  <input type="search" name="q" value="{{search.q}}">
  <button type="submit">Search</button>
</form>
{{#if search.unavailable}}
  <p>Search is unavailable at the moment.</p>
{{else if search.q}}
  <p>{{search.total}} results for <q>{{search.q}}</q></p>
  <ol>
    {{#each search.hits}}
    <li>
      {{#if address}}<a href="{{address}}">{{title}}</a>{{else}}{{title}}{{/if}}
      <p>{{{snippet}}}</p>
    </li>
    {{/each}}
  </ol>
  {{#if search.links.next}}<a rel="next" href="{{search.links.next}}">Next</a>{{/if}}
{{/if}}
```

The example set has a complete results template in `templates/components/search-results.hbs`.

## A search box on every page

A form with the method `get`, a field named `q` and the address of a results page as `action` is enough. The address is content, so it is best published with the [shared data](/templates/shared-data), such as `labels.searchPage`, and read by the layout:

```handlebars
{{#if labels.searchPage}}
<form action="{{labels.searchPage}}" method="get" role="search">
  <input type="search" name="q" aria-label="Search text">
  <button type="submit">Search</button>
</form>
{{/if}}
```

`search` is the name of the search data in results pages; a set with a search section cannot use it as the name of shared data or a menu.

## Searching from a script

Browser applications use the public JSON query [`/api/v1/search`](/reference/api#search) with the same parameters and the same hits.
