## ADDED Requirements

### Requirement: List menus
A list menu SHALL take its entries from the list of its name carried by the nearest page at or above the current page, or be empty if there is none.

#### Scenario: Default footer
- **GIVEN** the root carries a list `footer` and a list menu shows it
- **WHEN** a page anywhere in the site is rendered
- **THEN** the menu lists the root's entries in their order

#### Scenario: Footer of a sub-site
- **GIVEN** the root and a page that starts a section both carry a list `footer`
- **WHEN** a page inside the section is rendered
- **THEN** the menu lists the section page's entries, and a page outside the section gets the root's entries

### Requirement: Entries of a list menu
An entry referring to a page SHALL hold its own title if it states one, else that page's title, and the page's path, and SHALL mark the current page and its ancestors, also for a page kept out of tree menus. An entry with an address SHALL hold its title and address and be marked external. The system SHALL leave out an entry whose page is not stored or cannot be reached, and SHALL add the values the entry carries.

#### Scenario: Current page in a list
- **WHEN** a hidden page that a list refers to is rendered
- **THEN** its entry in the list menu is marked current

#### Scenario: Title of a shortcut
- **GIVEN** a list entry that refers to the page "Press area" with the title "Press"
- **WHEN** a page is rendered
- **THEN** the entry shows "Press" and the path of "Press area"

#### Scenario: Removed page
- **WHEN** a page a list refers to is removed
- **THEN** the list menu leaves its entry out and keeps the others

#### Scenario: Link and values
- **GIVEN** a list with a link to an address outside the site and a page reference with the value `isSignLanguage`
- **WHEN** a page is rendered
- **THEN** the link's entry holds its title, the address and the external mark, and the page's entry holds `isSignLanguage`

### Requirement: Menus without entries
A menu that wraps its entries under a key and has no entries SHALL be delivered as `null`, so that a template can test it as false. A menu that does not wrap its entries SHALL be an empty list.

#### Scenario: Empty meta menu
- **GIVEN** a list menu that wraps its entries under `pages`, and a section page that carries an empty list
- **WHEN** a page inside the section is rendered
- **THEN** the templates find the menu as `null`, and a template that draws it only if it is set draws nothing

#### Scenario: Empty breadcrumb of an item
- **GIVEN** a breadcrumb menu that wraps its entries under `pages`
- **WHEN** an item is rendered by its id
- **THEN** the templates find the breadcrumb as `null`
