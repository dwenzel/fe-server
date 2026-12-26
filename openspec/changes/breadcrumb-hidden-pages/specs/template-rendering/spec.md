## ADDED Requirements

### Requirement: Breadcrumbs without hidden pages
A breadcrumb that states `hidden: skip` SHALL leave out every page marked hidden in the part of the line it shows, the current page included, and keep the pages below them. It SHALL number the levels of the entries it shows consecutively and mark no entry current when the current page is left out. Without the option, a breadcrumb SHALL list hidden pages.

#### Scenario: Hidden page above
- **GIVEN** a breadcrumb menu starting at the root with `hidden: skip`
- **WHEN** a page on the third level is rendered whose parent on the second level is marked hidden
- **THEN** the breadcrumb lists the root, the page on the first level and the page itself, with consecutive levels, the last marked current

#### Scenario: Hidden current page
- **GIVEN** a breadcrumb menu starting at the root with `hidden: skip`
- **WHEN** a page marked hidden on the first level is rendered
- **THEN** the breadcrumb lists the root only, and no entry is marked current

#### Scenario: Skipping after the level it begins at
- **GIVEN** a breadcrumb menu starting at the root, beginning at level 1, with `hidden: skip`
- **WHEN** a page on the second level is rendered whose parent on the first level is marked hidden
- **THEN** the breadcrumb lists the page itself only

#### Scenario: Without the option
- **GIVEN** a breadcrumb menu starting at the root without `hidden`
- **WHEN** a page below a hidden page is rendered
- **THEN** the breadcrumb lists the hidden page
