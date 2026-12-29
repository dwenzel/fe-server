# Content model

The server knows pages and items. This page explains the terms the rest of the documentation uses. The reasons behind them are in the [concept](/concept).

## Pages

A page is an addressable unit of content. Pages form a tree:

- One page is the **root** (`isRoot: true`). It has no parent and no slug and is delivered at `/`.
- Every other page has a **parent** and a **slug**, the path segment it adds to the parent's path.

| Page | Parent | Slug | Path |
|---|---|---|---|
| Home | none (root) | none | `/` |
| Products | Home | `products` | `/products` |
| Product X | Products | `product-x` | `/products/product-x` |

The depth of the tree is not limited. A path that matches no page answers 404.

A page has a **type**, which selects its template and the schema of its data. A page without a type has the type `default`.

A **redirect page** has no type and no content. Its address answers with a redirect to another page, its first child page or an external address; the pages below it are delivered as usual. See [Redirect pages](/publishers/pages#redirect-pages).

A page may state a **locale**, such as `de-DE`. A page without one has the locale of its nearest ancestor that has one: its *effective locale*. A language version of a site is therefore a branch of the tree whose top page states the locale.

## Items

An item is a piece of content with an `id`, a `type` and `data`. It exists in one of two ways:

- **Embedded** in a slot of a page or of another item. It is stored, replaced and removed together with its holder.
- **Independent**, written on its own. It can be used in any number of places, and a change shows everywhere at once.

## Slots

A page or item holds its child items in named **slots**, in order. The type defines which slots there are, for example `left` and `right` for a two-column item. A slot entry is an embedded item or a reference to an independent item. An item does not know where it is placed.

## Selections

A **selection** is a query in the data of a page or item, for example "the latest five news entries of a category". The server resolves it each time it delivers the content, so a list is current without being published again. A selection picks independent items or pages.

## Types

A **type definition** describes one type of page or item: a JSON Schema for its data, its slots, and the template that renders it. The server checks everything it receives against these definitions. They are part of the [template set](/templates/), and content sources can read but not change them.

An item type is delivered in one of two modes: `template` items are rendered as part of their page; `data` items provide JSON to an application and produce no markup.

## Shared data

**Shared documents** hold data every page needs, such as interface labels, optionally per locale. They are published once and are available to every template.

## Files

Data refers to images and documents for download by address. A source can [upload](/publishers/files) them to the server, which then delivers them under `/files/`, or name files on another host.

## Targets

A server instance serves one **target**, for example `preview` or `production`. A source publishes to each target separately.

## HTML or JSON

Pages and items are delivered in both formats at the same address:

1. An `Accept` header that is exactly `application/json` gives JSON.
2. Otherwise the query parameter `format=html` or `format=json` decides, if given.
3. Otherwise the type the `Accept` header prefers decides, with HTML first if it accepts both.

A delivered page holds its complete item tree: references are replaced by the items they refer to, and what a selection picks is given next to the data under `selected`.
