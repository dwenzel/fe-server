## MODIFIED Requirements

### Requirement: Page navigation properties
A page MAY carry a `navigation` object with a menu title (`title`, a non-empty string), a flag that keeps it out of menus (`hidden`, a boolean), its order among its siblings (`position`, an integer), a flag that makes it the start of a section of the site (`section`, a boolean), and named menu lists (`menus`). The system SHALL reject a page whose `navigation` is not such an object or holds other properties, and SHALL store and deliver it with the page.

#### Scenario: Menu title and position
- **WHEN** a client writes a page with `navigation` holding a title and a position
- **THEN** the system stores the page and delivers it with that `navigation`

#### Scenario: Unknown navigation property
- **WHEN** a client writes a page whose `navigation` holds a property other than `title`, `hidden`, `position`, `section` or `menus`
- **THEN** the system rejects the page and names the property

## ADDED Requirements

### Requirement: Menu lists of a page
The `menus` of a page's navigation SHALL be an object of non-empty names and lists. An entry of a list SHALL name either a page by its id, optionally with its own title, or an address outside the site with a title, and MAY add further values in `values`. The system SHALL reject a page with an invalid list and report every violation with its location. It SHALL NOT require a referenced page to be stored.

#### Scenario: Footer list on the root
- **WHEN** a client writes the root page with a list `footer` of two page references and one link
- **THEN** the system stores the page and delivers it with that list

#### Scenario: Invalid entry
- **WHEN** a list entry has neither a page nor an address, or an address without a title
- **THEN** the system rejects the page and names the location of the entry

#### Scenario: Reference to a page not yet stored
- **WHEN** a list refers to a page that is published later
- **THEN** the system stores the page that carries the list
