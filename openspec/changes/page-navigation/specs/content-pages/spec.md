## ADDED Requirements

### Requirement: Page navigation properties
A page MAY carry a `navigation` object with a menu title (`title`, a non-empty string), a flag that keeps it out of menus (`hidden`, a boolean), its order among its siblings (`position`, an integer), and a flag that makes it the start of a section of the site (`section`, a boolean). The system SHALL reject a page whose `navigation` is not such an object or holds other properties, and SHALL store and deliver it with the page.

#### Scenario: Menu title and position
- **WHEN** a client writes a page with `navigation` holding a title and a position
- **THEN** the system stores the page and delivers it with that `navigation`

#### Scenario: Unknown navigation property
- **WHEN** a client writes a page whose `navigation` holds a property other than `title`, `hidden`, `position` or `section`
- **THEN** the system rejects the page and names the property
