## MODIFIED Requirements

### Requirement: Selections in templates
The system SHALL hand a template the items picked by a selection as a list, in place of the selection in the template's data. Each entry SHALL hold the id, the type and the data of the picked item or page, and for a page also its metadata and path. The template of the item that holds the selection renders the entries. When the type definition binds the selection, the binding SHALL decide the key, the form and the shape of the entries instead.

#### Scenario: News list
- **GIVEN** a list item whose data holds a selection under `entries`
- **WHEN** a page containing the list is rendered
- **THEN** the list's template receives under `entries` the picked items in order and can render a teaser for each

#### Scenario: Empty selection
- **WHEN** a selection picks no items
- **THEN** the template receives an empty list

#### Scenario: Selection without a binding
- **GIVEN** a type definition that declares `entries` as a selection and states no binding for it
- **WHEN** an item of that type is rendered
- **THEN** its template receives under `entries` entries with id, type and data, and for pages metadata and path

## ADDED Requirements

### Requirement: Key and form of a bound selection
A type definition MAY bind a selection property with a key and a form. The template SHALL receive what the selection picked under the key, or under the property's name when no key is stated, and not under the property's name otherwise. With the form `list`, the default, it SHALL receive all entries in order; with the form `one`, the first entry alone, and nothing when the selection picks nothing.

#### Scenario: Entries under another key
- **GIVEN** a list type that binds its selection `entries` with the key `records`
- **WHEN** a list picking three pages is rendered
- **THEN** its template receives the three entries under `records` and nothing under `entries`

#### Scenario: One picked page
- **GIVEN** a teaser type that binds its selection `picked` with the key `project` and the form `one`
- **WHEN** a teaser whose selection picks one page is rendered
- **THEN** its template receives under `project` that page's entry as an object, not a list

#### Scenario: Nothing picked for the form one
- **GIVEN** the same teaser type
- **WHEN** a teaser whose selection picks nothing is rendered
- **THEN** its template receives no value under `project`

### Requirement: Shape of the entries of a bound selection
A binding of a selection MAY shape each entry: from a base, an object at a path of the picked entry, and from entry values, each a key of the entry with a path to a value of the picked entry. A path SHALL be `id`, `type`, `path`, or `data` or `metadata` followed by property names. Entry values SHALL be set over the base; a value the picked entry lacks SHALL be left out. A binding with neither SHALL keep the unshaped entry.

#### Scenario: Teaser fields at the top of each entry
- **GIVEN** a list type whose selection binding states the base `data.teaser` and the entry value `url` from `path`
- **WHEN** a list picking a page whose `data.teaser` holds `headline` and `picture` is rendered
- **THEN** the entry holds `headline`, `picture` and `url`, and not `id`, `type` or `data`

#### Scenario: Value the picked page lacks
- **GIVEN** a binding with the entry value `subtitle` from `data.subtitle`
- **WHEN** a picked page has no `subtitle` in its data
- **THEN** its entry holds no `subtitle`

#### Scenario: Base that is not an object
- **GIVEN** a binding with the base `data.teaser`
- **WHEN** a picked page has no `teaser` or a `teaser` that is not an object
- **THEN** its entry holds only the entry values

#### Scenario: Entry value over the base
- **GIVEN** a binding with the base `data.teaser` and the entry value `headline` from `data.title`
- **WHEN** a picked page has a teaser headline and a title
- **THEN** its entry's `headline` is the title

### Requirement: Nested keys of entry values
An entry value of a bound selection or of a list slot MAY name a nested position with property names separated by dots. The system SHALL place the value there and SHALL create the objects on the way, keeping values already placed at them.

#### Scenario: Kicker object
- **GIVEN** a selection binding with the entry values `kicker.docType` from `data.teaser.docType` and `kicker.publicationDate` from `data.teaser.publicationDate`
- **WHEN** a picked page with both values is rendered
- **THEN** its entry holds `kicker` as an object with `docType` and `publicationDate`

#### Scenario: Nested key under a base object
- **GIVEN** a binding with the base `data.teaser` and the entry value `event.top` from `data.top`
- **WHEN** a picked page whose teaser holds `event` with a start date is rendered
- **THEN** its entry's `event` holds the start date and `top`, and the picked page's own data is unchanged

### Requirement: Base of list slot entries
A slot bound as a list MAY state a base, a path `data` or `data` followed by property names. Each entry SHALL then start from a copy of that object of the child; the child's markup and the entry values SHALL be set over it. A child whose value at the path is not an object SHALL get an entry without base values.

#### Scenario: Contact cards from shared items
- **GIVEN** a list type that binds the slot `contacts` as a list under the key `contacts` with the base `data`
- **WHEN** a list with two contact items in that slot is rendered
- **THEN** its template receives two entries, each holding the contact's data and its markup

#### Scenario: Base for a markup binding
- **WHEN** a type definition states a base for a slot bound as markup
- **THEN** the type definition is rejected with a message naming the slot

#### Scenario: Base outside the child's data
- **WHEN** a type definition states the base `id` for a list slot
- **THEN** the type definition is rejected with a message naming the slot

### Requirement: Bindings of selections in type definitions
The system SHALL reject a set of type definitions in which a selection binding names a property that the type does not declare as a selection, states a form other than `list` or `one`, an empty key, or a base or entry value with a path outside the allowed paths, or an entry value with an empty key or a key that is not property names separated by dots. The message SHALL name the type and the property. A derived type SHALL inherit the selection bindings of its base unless it states its own.

#### Scenario: Binding of a property that is no selection
- **WHEN** a type definition binds `title`, which its schema does not declare as a selection
- **THEN** the set of type definitions is rejected with a message naming the type and `title`

#### Scenario: Unknown form
- **WHEN** a type definition binds a selection with the form `first`
- **THEN** the set of type definitions is rejected with a message naming the type and the property

#### Scenario: Path outside the picked entry
- **WHEN** a selection binding states an entry value with the path `slots.main`
- **THEN** the set of type definitions is rejected with a message naming the type and the property

#### Scenario: Inherited binding
- **GIVEN** a list type with a selection binding and a type derived from it that states none
- **WHEN** a list of the derived type is rendered
- **THEN** its template receives the entries as the base type's binding shapes them

### Requirement: Bound selections in data delivery
Selection bindings SHALL apply to templates only. Content delivered as JSON SHALL hold its selections' entries unshaped.

#### Scenario: Item delivered as JSON
- **GIVEN** an item of a type that binds its selection `entries` with the key `records`
- **WHEN** a client requests the item as JSON
- **THEN** the response holds the selection and what it picked in the same form as for a type without a binding
