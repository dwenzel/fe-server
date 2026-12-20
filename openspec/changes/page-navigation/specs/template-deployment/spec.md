## ADDED Requirements

### Requirement: Menus in the manifest
The manifest of a set MAY declare named menus. Each menu SHALL state its kind, `tree` or `breadcrumb`. A tree MAY state the path of the page it starts from and its depth, a breadcrumb whether it includes the root. A menu MAY state the number of its first level, the key under which its entries are wrapped, and new names for the fields of an entry. The system SHALL not activate a set with an invalid menu declaration and SHALL report the menu and the problem.

#### Scenario: Menus declared
- **WHEN** a set declares a tree menu starting at the root with depth 2 and a breadcrumb
- **THEN** the system activates the set

#### Scenario: Unknown kind
- **WHEN** a set declares a menu of a kind other than `tree` or `breadcrumb`
- **THEN** the system does not activate the set and reports the menu's name

#### Scenario: Unknown field
- **WHEN** a menu renames a field that entries do not have
- **THEN** the system does not activate the set and reports the menu's name and the field
