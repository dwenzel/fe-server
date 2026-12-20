## ADDED Requirements

### Requirement: Menus of a page
When a page of a Handlebars set is rendered, the system SHALL compute every menu the manifest declares for that page and make it available in every template under the menu's name, as shared data. An entry SHALL hold the page's title, path and level, SHALL mark the current page and its ancestors, and in a tree SHALL hold the entries of the next level while the depth allows.

#### Scenario: Main menu
- **GIVEN** a tree menu starting at the root with depth 2
- **WHEN** a page on the second level is rendered
- **THEN** a template three levels deep finds the menu with the first-level pages and their children, the page's parent marked active and the page marked active and current

#### Scenario: Breadcrumb
- **WHEN** a page on the third level is rendered with a breadcrumb menu declared
- **THEN** the breadcrumb lists the root, the two pages above and the page itself, the last marked current

#### Scenario: Field names of the set
- **GIVEN** a tree menu of depth 2 that wraps its entries under `pages` and renames `path` to `link` and `level` to `lvl`
- **WHEN** a page is rendered
- **THEN** the templates find the first-level entries under `pages` with `link` and `lvl`, and each entry's `children` as a plain list whose entries also have `link` and `lvl`

#### Scenario: Levels from 0
- **GIVEN** a tree menu with the first level numbered 0
- **WHEN** a page is rendered
- **THEN** the entries of the first level have level 0 and their children level 1

#### Scenario: Breadcrumb without the root
- **GIVEN** a breadcrumb menu that does not include the root
- **WHEN** a page on the third level is rendered
- **THEN** the breadcrumb lists the page on the first level, the one on the second and the page itself

### Requirement: Pages in menus
A tree SHALL list child pages ordered by their navigation position, pages without a position after those with one, in the order they were first stored. It SHALL leave out pages whose navigation marks them hidden, together with the pages below them. The title of an entry SHALL be the page's navigation title, else its metadata title, else its name.

#### Scenario: Hidden page
- **WHEN** a page is marked hidden in its navigation properties
- **THEN** no tree lists it or the pages below it, and a breadcrumb of a page below it still lists it

#### Scenario: Title fallback
- **WHEN** a page has no navigation title but a metadata title
- **THEN** its entry shows the metadata title
