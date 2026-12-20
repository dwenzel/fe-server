# Proposal

## Why

Pages of a Handlebars set are rendered by type and receive no page tree, so a project's templates cannot show menus or a breadcrumb. Only the generic templates of Pug and Mustache sets get the page tree. A frontend bundle's menu templates expect lists of entries in their own shape, under their own names, and they are deployed as built, so the server has to deliver menus in the shape the set asks for. The content model also lacks what menus need: an order among sibling pages, a way to keep a page out of menus, a separate menu title, and a way to mark the start of a section of a site that has menus of its own.

Menus that follow the page tree, a main menu and a breadcrumb, can be derived by the server from what it stores, without knowledge of the source. Menus that a source composes by its own rules, such as a footer menu taken from a folder it does not publish, are not part of this change (see below).

## What Changes

- A page can carry an optional `navigation` object: `title` (the menu title), `hidden` (kept out of menus), `position` (the order among siblings) and `section` (the page starts a section of the site, such as a sub-site with its own menus).
- The set's manifest can declare named **menus** of two kinds:
  - **tree**: the pages below a start page, to a depth, optionally limited to a number of entries on the first level;
  - **breadcrumb**: the pages from a start page down to the current page, optionally from a given level on.
- A menu starts at the root, at a page given by its path, or at the section of the current page: the nearest page above or at it that starts a section, else the root.
- A menu names the field names its templates read (for example `link` instead of `path`), the number of its first level, whether its first-level entries are wrapped in an object (for example `{ "pages": [...] }`), and further values of a page to put into each entry (for example a subtitle from the page's data).
- When a page is rendered, every declared menu is computed for that page and made available in every template of the set under the menu's name, like shared data. An entry holds the title, path, level, whether it is the current page or an ancestor of it, and for a tree its child entries.
- An invalid menu declaration makes the set invalid.

Not part of this change:
- Menus a source composes by its own rules (footer and meta menus from folders, fixed lists of pages, entries for records on detail pages). A later change lets a source publish such a menu as a list of page references, which the server resolves and marks like a derived menu.
- Menu entries that point elsewhere (shortcuts, external links).
- A language switch. It needs a link between a page and its translations in the content model, and rules for what is available in a language without a fallback; that is explored separately.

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
- The CMS adapter maps the menu title, the "hide in menu" flag, the sorting and the start of a section of a page to `navigation`; that is done in its own repository.
