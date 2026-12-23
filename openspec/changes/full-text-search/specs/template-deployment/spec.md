# Spec Delta

## ADDED Requirements

### Requirement: Search section in the manifest
The manifest of a set MAY declare a search section: per page and item type the fields that go into the index and the index field each fills (title, text, summary, date, image or a named filter field), the fields whose files are indexed, the filters a query may use, the fields returned with hits, and the page type of results pages. The system SHALL NOT activate a set whose search section names an unknown type or a field its type does not define, and SHALL report each problem.

#### Scenario: Valid search section
- **WHEN** a set declares a search section that maps the `title` and `bodytext` fields of its types and names `search-results` as results type
- **THEN** the system activates the set

#### Scenario: Unknown field
- **WHEN** a set's search section maps the field `body` of a type that defines no field `body`
- **THEN** the system does not activate the set and names the type and the field
