## ADDED Requirements

### Requirement: Values of children in list entries
For a slot bound as a list, the type definition MAY name further entry keys, each with a path to a value of the child: `id`, `type`, or `data` followed by property names. Each entry SHALL then hold those values under their keys beside the child's markup, and SHALL leave out a value the child lacks.

#### Scenario: Panel titles
- **GIVEN** an item type that binds the slot `panels` as a list under the key `items` with the entry key `renderedContent` and the entry value `label` from `data.header`
- **WHEN** an item of that type with two children in `panels` is rendered, one with a header and one without
- **THEN** its template receives under `items` two entries, each holding the child's markup under `renderedContent`, the first also its header under `label`, the second no `label`

#### Scenario: Entry values for a markup binding
- **WHEN** a type definition names entry values for a slot bound as markup
- **THEN** the type definition is rejected with a message naming the slot

#### Scenario: Path outside the child's id, type and data
- **WHEN** a type definition names an entry value with a path that does not start with `id`, `type` or `data`
- **THEN** the type definition is rejected with a message naming the slot
