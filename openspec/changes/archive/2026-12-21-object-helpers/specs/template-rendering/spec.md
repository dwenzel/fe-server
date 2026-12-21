## ADDED Requirements

### Requirement: Leaving out values in templates
The system SHALL offer Handlebars templates a helper that gives an object without the properties it names, and one that gives an object with only the properties it names. The names SHALL be given as further arguments, as lists, or both. The object passed in SHALL stay unchanged. A value that is not an object SHALL give an empty object.

#### Scenario: Contact without email and phone
- **GIVEN** a list item whose data holds `hide` with `contactEmail` and `contactPhone`, and entries that each hold a name, a picture, an email address and a phone number
- **WHEN** its template renders each entry with the contact template, passing the entry without the properties named in `hide`
- **THEN** each contact shows name and picture, and no email address or phone number

#### Scenario: Same contact in another list
- **GIVEN** the same contact listed by a second list item with an empty `hide`
- **WHEN** the page with both lists is rendered
- **THEN** the second list shows the contact with all its parts

#### Scenario: Only named properties
- **WHEN** a template passes an object with only `title` and `firstName` picked
- **THEN** the receiving template sees those two properties and no others

#### Scenario: Not an object
- **WHEN** a template leaves out properties of a missing value
- **THEN** it passes an empty object and the page is delivered
