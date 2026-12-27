## MODIFIED Requirements

### Requirement: Menus in the manifest
The manifest of a set MAY declare named menus of the kind `tree`, `breadcrumb`, `list` or `languages`, with options for their start or list, extent, hidden pages in breadcrumbs, the shape of entries, a least number of entries and fixed values. A `languages` menu takes only the last three. The system SHALL not activate a set with an invalid menu declaration, including an option of another kind, and SHALL report the menu and the problem.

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

#### Scenario: Language switch in another shape
- **WHEN** a languages menu wraps its entries under `languages`, states `minEntries: 2`, the values `{ available: true }`, and renames `language` to `twoLetterIsoCode`
- **THEN** the system activates the set

## ADDED Requirements

### Requirement: Least number of entries and fixed values in the manifest
The least number of entries of a menu (`minEntries`) SHALL be a positive integer. Fixed values (`values`) SHALL be an object whose values are text, numbers or booleans, SHALL be declared only for a menu that wraps its entries, and SHALL NOT use the name under which the entries are wrapped. The system SHALL not activate a set that breaks one of these rules, and SHALL report the menu and the option or the value's name.

#### Scenario: Invalid least number of entries
- **WHEN** a menu states `minEntries` as 0, as -1, as 1.5 or as text
- **THEN** the system does not activate the set and reports the menu's name and the option

#### Scenario: Values without wrapped entries
- **WHEN** a menu states values but does not wrap its entries
- **THEN** the system does not activate the set and reports the menu's name and the option

#### Scenario: Values that clash with the entries
- **WHEN** a menu wraps its entries under `languages` and states a value named `languages`
- **THEN** the system does not activate the set and reports the menu's name and the value's name

#### Scenario: Value that is not plain
- **WHEN** a menu states values that are not an object, or a value that is an object, a list or null
- **THEN** the system does not activate the set and reports the menu's name and the option
