## MODIFIED Requirements

### Requirement: Menus in the manifest
The manifest of a set MAY declare named menus, each of the kind `tree`, `breadcrumb`, `list` or `languages`, with options for where it starts or which list it shows, its extent, how a breadcrumb treats hidden pages, and the shape of its entries. A `languages` menu takes only options for the shape of its entries. The system SHALL not activate a set with an invalid menu declaration, including an option of another kind, and SHALL report the menu and the problem.

#### Scenario: Menus declared
- **WHEN** a set declares a tree menu starting at the section with depth 2, a breadcrumb starting at the root, a list menu showing the list `footer` and a languages menu
- **THEN** the system activates the set

#### Scenario: Unknown kind
- **WHEN** a set declares a menu of a kind other than `tree`, `breadcrumb`, `list` or `languages`
- **THEN** the system does not activate the set and reports the menu's name

#### Scenario: Unknown field
- **WHEN** a menu renames a field that entries do not have
- **THEN** the system does not activate the set and reports the menu's name and the field

#### Scenario: Option of the other kind
- **WHEN** a breadcrumb menu states a depth, a tree menu states the level it begins at, a list menu states where it starts, or a languages menu states where it starts or a depth
- **THEN** the system does not activate the set and reports the menu's name and the option

#### Scenario: Breadcrumb that skips hidden pages
- **WHEN** a breadcrumb menu states `hidden: skip`
- **THEN** the system activates the set

#### Scenario: Invalid value for hidden pages
- **WHEN** a breadcrumb menu states `hidden: drop`, or a tree menu states `hidden`
- **THEN** the system does not activate the set and reports the menu's name and the option
