## ADDED Requirements

### Requirement: Menus in the manifest
The manifest of a set MAY declare named menus, each of the kind `tree` or `breadcrumb`, with options for where it starts, its extent, and the shape of its entries. The system SHALL not activate a set with an invalid menu declaration, including an option of the other kind, and SHALL report the menu and the problem.

#### Scenario: Menus declared
- **WHEN** a set declares a tree menu starting at the section with depth 2 and a breadcrumb starting at the root
- **THEN** the system activates the set

#### Scenario: Unknown kind
- **WHEN** a set declares a menu of a kind other than `tree` or `breadcrumb`
- **THEN** the system does not activate the set and reports the menu's name

#### Scenario: Unknown field
- **WHEN** a menu renames a field that entries do not have
- **THEN** the system does not activate the set and reports the menu's name and the field

#### Scenario: Option of the other kind
- **WHEN** a breadcrumb menu states a depth, or a tree menu states the level it begins at
- **THEN** the system does not activate the set and reports the menu's name and the option
