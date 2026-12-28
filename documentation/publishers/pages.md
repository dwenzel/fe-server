# Pages

```json
{
  "id": "22222222-2222-4222-8222-222222222222",
  "isRoot": false,
  "parent": "11111111-1111-4111-8111-111111111111",
  "slug": "news",
  "name": "News",
  "type": "default",
  "locale": "en-US",
  "metadata": { "title": "News", "description": "What is new" },
  "data": { "description": "All news at a glance" },
  "navigation": { "position": 2 },
  "assets": [ { "kind": "script", "src": "https://assets.example.org/app.js" } ],
  "slots": { "main": [] }
}
```

| Property | Meaning |
|---|---|
| `id` | UUID, required |
| `isRoot` | `true` for the root page, `false` for every other page |
| `parent` | id of the parent page; not for the root |
| `slug` | path segment of letters, digits, hyphens and underscores; not for the root |
| `name` | name of the page; used as title if the metadata has none |
| `type` | page type of the template set; default: `default` |
| `locale` | language with optional script and region, such as `de` or `de-DE`; inherited from the nearest ancestor if missing |
| `translationOf` | id of the page this page translates; see Languages below |
| `metadata` | `title`, `description`, `robots`, `keywords` (a list) |
| `data` | content of the page, valid against the schema of its type |
| `navigation` | how the page appears in menus, see below |
| `cache` | how long browsers may keep the delivered page: `{ "maxAge": <seconds> }`, see below |
| `assets` | styles and scripts this page loads in addition to those of the set: `kind` is `style` or `script`, `src` the address |
| `slots` | child items, see [Items and slots](/publishers/items) |

Always state `isRoot`. The server checks that a page has a parent and a slug only if `isRoot` is `false`; a page without the three is stored but cannot be reached by a path.

## Writing and removing

| Request | Effect |
|---|---|
| `POST /api/v1/backend/pages` | stores the page, replacing one with the same id |
| `PUT /api/v1/backend/pages/{id}` | replaces a stored page; 404 if it is not stored |
| `DELETE /api/v1/backend/pages/{id}` | removes the page |

- A write replaces the page **as a whole**, with all items embedded in it. Items left out are removed. There is no partial update.
- A page with child pages cannot be deleted. Remove the children first, or the whole branch in one [batch](/publishers/batches).
- Moving a page means writing it with another `parent` or `slug`. The paths of all pages below it change with it. The server does not redirect from old paths.
- There can be only one root page.

## Languages

Publish each language version as a branch of the tree and set the locale on its top page:

```
/            root, locale de-DE
/ueber-uns   inherits de-DE
/en          locale en-US
/en/about    inherits en-US
```

If the server is configured with a list of locales, a page with another one is rejected.

A translation names the page it translates in `translationOf`, usually the page in the default language:

```json
{ "id": "…", "parent": "…", "slug": "about", "translationOf": "<id of /ueber-uns>" }
```

A page and the pages that name it form a translation group, which [language menus](/templates/menus#language-menus) list so that visitors can switch to the same page in another language. The named page need not be stored yet: a translation can be published before its original, and joins the group once the original arrives. A page cannot name itself, and a page that is itself a translation is not named by others: all translations name the same original.

## Navigation

The optional `navigation` object describes how a page appears in the [menus](/templates/menus) of the template set:

| Property | Meaning |
|---|---|
| `title` | title in menus; else the metadata title, else the name |
| `hidden` | `true` leaves the page and everything below it out of tree menus |
| `position` | whole number for the order among sibling pages |
| `section` | `true` if the page starts a section, such as a sub-site |
| `menus` | lists for menus of chosen pages, see below |

Other properties are rejected.

## Lifetime in browsers

The optional `cache` object says how long browsers and other caches may keep the delivered page, in seconds from `0` to `31536000`:

```json
"cache": { "maxAge": 86400 }
```

- The page is sent with `Cache-Control: public, max-age=86400`. Without `cache`, the operator's default applies, which is `no-cache` unless configured.
- A visitor who holds the page sees that copy until the lifetime ends, **also after the page was published again**. The server cannot recall it. Give long lifetimes only to pages whose changes may wait that long.
- `0` sends `no-cache`: browsers keep the page but ask the server before each use, and see a new publication at once.

See [Caching in browsers](/operators/client-caching) for what the server sends.

## Menu lists

A menu that does not follow the page tree, such as a footer, is published as a named list on a page. It applies to that page and all pages below it, until one of them carries a list of the same name:

```json
"navigation": { "menus": { "footer": [
  { "page": "33333333-3333-4333-8333-333333333333" },
  { "page": "44444444-4444-4444-8444-444444444444", "title": "Press", "values": { "icon": "news" } },
  { "url": "https://example.org/shop", "title": "Shop" }
] } }
```

- An entry has either `page`, the id of a page with an optional title of its own, or `url` with a `title`.
- `values` are passed to the template as they are. The names `title`, `path`, `active`, `current` and `external` are reserved.
- A page referred to need not be stored yet. Entries whose page is missing are left out of the menu.
- The template set decides which list names it shows.
