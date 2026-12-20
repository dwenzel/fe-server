# Proposal

## Why

Pages of a Handlebars set are rendered by type and receive no page tree, so a project's templates cannot show menus or a breadcrumb. Only the generic templates of Pug and Mustache sets get the page tree. A frontend bundle's menu templates expect lists of entries in their own shape, under their own names, and they are deployed as built, so the server has to deliver menus in the shape the set asks for. The content model also lacks what menus need: an order among sibling pages, a way to keep a page out of menus, and a separate menu title.

## What Changes

- A page can carry an optional `navigation` object: `title` (the menu title), `hidden` (kept out of menus) and `position` (the order among siblings).
- The set's manifest can declare named **menus**. Each menu names its kind (`tree` or `breadcrumb`), and for a tree the page it starts from and its depth. It can set the number of the first level (`firstLevel`, default 1), and a breadcrumb can leave out the root (`includeRoot`). It names the field names its templates read (for example `link` instead of `path`) and whether the entries of the first level are wrapped in an object (for example `{ "pages": [...] }`).
- When a page is rendered, every declared menu is computed for that page and made available in every template of the set under the menu's name, like shared data. An entry holds the title, path, level, whether it is the current page or an ancestor of it, and for a tree its child entries.
- An invalid menu declaration makes the set invalid.

Not part of this change: menus whose entries are not pages of the tree, such as footer or meta menus a CMS takes from folders it does not publish. These come in a later change.

## Capabilities

### Modified Capabilities

- `content-pages`: the optional `navigation` object of a page.
- `template-deployment`: menus declared in the manifest, and their validation.
- `template-rendering`: menus in the templates of a page.

## Impact

- `spec/feServerAPI.yaml`: `navigation` on Page.
- `src/middleware/pages.js`: validating `navigation`; the page tree in order without hidden pages.
- `src/services/templates/template-set.js`: manifest entry `menus`.
- New `src/services/templates/menus.js`; `document-renderer.js` and `pagesRouter.js` hand the menus to the render.
- Example set, README.
- The CMS adapter maps the menu title, the "hide in menu" flag and the sorting of a page to `navigation`; that is done in its own repository.
