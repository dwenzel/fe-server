## ADDED Requirements

### Requirement: Menus of a page
When a page of a Handlebars set is rendered, the system SHALL compute every menu the manifest declares for that page and make it available in every template under the menu's name, as shared data. An entry SHALL hold the page's title, path and level, SHALL mark the current page and its ancestors, and in a tree SHALL hold the entries of the next level while the depth allows.

#### Scenario: Main menu
- **GIVEN** a tree menu starting at the root with depth 2
- **WHEN** a page on the second level is rendered
- **THEN** a template three levels deep finds the menu with the first-level pages and their children, the page's parent marked active and the page marked active and current

#### Scenario: Breadcrumb
- **WHEN** a page on the third level is rendered with a breadcrumb menu starting at the root
- **THEN** the breadcrumb lists the root, the two pages above and the page itself, the last marked current

#### Scenario: Field names of the set
- **GIVEN** a tree menu of depth 2 that wraps its entries under `pages` and renames `path` to `link` and `level` to `lvl`
- **WHEN** a page is rendered
- **THEN** the templates find the first-level entries under `pages` with `link` and `lvl`, and each entry's `children` as a plain list whose entries also have `link` and `lvl`

#### Scenario: Levels from 0
- **GIVEN** a tree menu with the first level numbered 0
- **WHEN** a page is rendered
- **THEN** the entries of the first level have level 0 and their children level 1

### Requirement: Menus of a section
A menu that starts at the section SHALL start at the nearest page above or at the current page that starts a section, or at the root if there is none. A tree starting there SHALL list the pages below that page; a breadcrumb SHALL begin with that page.

#### Scenario: Sub-site menu
- **GIVEN** a page below the root that starts a section, with pages below it, and a tree menu starting at the section
- **WHEN** a page inside the section is rendered
- **THEN** the menu lists the pages below the section's page, not the pages below the root

#### Scenario: Page outside every section
- **WHEN** a page that belongs to no section is rendered with a tree menu starting at the section
- **THEN** the menu lists the pages below the root

#### Scenario: Breadcrumb of a sub-site
- **GIVEN** a breadcrumb menu starting at the section
- **WHEN** a page two levels below the section's page is rendered
- **THEN** the breadcrumb lists the section's page, the page between and the page itself

### Requirement: Pages in menus
A tree SHALL list child pages by navigation position, pages without one after those with one in the order they were first stored, and at most the stated number of entries on its first level. It SHALL leave out pages marked hidden, with the pages below them. A breadcrumb SHALL leave out the entries above the level it begins at.

#### Scenario: Hidden page
- **WHEN** a page is marked hidden in its navigation properties
- **THEN** no tree lists it or the pages below it, and a breadcrumb of a page below it still lists it

#### Scenario: Limited first level
- **GIVEN** a tree menu of at most five entries
- **WHEN** the start page has seven visible child pages
- **THEN** the menu lists the first five in order

#### Scenario: Breadcrumb without the start page
- **GIVEN** a breadcrumb menu starting at the root and beginning at level 1
- **WHEN** a page on the second level is rendered
- **THEN** the breadcrumb lists the page on the first level and the page itself

### Requirement: Entries of a menu
The title of an entry SHALL be the page's navigation title, else its metadata title, else its name. An entry SHALL hold the further values of the page the menu names, and SHALL leave out a value the page lacks.

#### Scenario: Title fallback
- **WHEN** a page has no navigation title but a metadata title
- **THEN** its entry shows the metadata title

#### Scenario: Further value of a page
- **GIVEN** a tree menu that puts `data.subtitle` of a page into its entry as `subtitle`
- **WHEN** one listed page has a subtitle and another has none
- **THEN** the first entry holds the subtitle and the second holds no `subtitle`
