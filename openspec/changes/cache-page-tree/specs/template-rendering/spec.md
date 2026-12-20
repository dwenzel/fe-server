## ADDED Requirements

### Requirement: Menus follow the stored pages
The menus of a request SHALL reflect every publication, republication and removal of a page that was completed before the request began, whether sent on its own or within a batch, and the menu declarations of the set active when the request began. While no page is published or removed and no set is activated, computing the menus of a request SHALL NOT read the stored pages.

#### Scenario: Page published
- **GIVEN** a tree menu starting at the root
- **WHEN** a page is published below the root and a page is rendered afterwards
- **THEN** the menu lists the new page

#### Scenario: Page republished
- **WHEN** a listed page is republished with another navigation title, or marked hidden, and a page is rendered afterwards
- **THEN** the menu shows the new title, or no longer lists the page

#### Scenario: Pages removed in a batch
- **WHEN** a batch removes a listed page with the pages below it and a page is rendered afterwards
- **THEN** the menu lists none of them

#### Scenario: Set activated
- **GIVEN** a set whose menu puts no further value of a page into its entries
- **WHEN** a set whose menu puts `data.subtitle` into its entries is activated and a page is rendered afterwards
- **THEN** the entries of pages with a subtitle hold it

#### Scenario: Unchanged pages
- **WHEN** two pages are rendered one after the other and no page is published or removed between them
- **THEN** computing the menus of the second request does not read the stored pages

#### Scenario: Items and shared data
- **WHEN** an independent item or a shared document is published between two requests
- **THEN** the menus of the second request are computed without reading the stored pages
