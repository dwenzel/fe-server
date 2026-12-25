# Spec Delta

## ADDED Requirements

### Requirement: Error templates in the manifest
The manifest of a set MAY declare error templates under `errors`: per HTTP status code from 400 to 599, or `default`, an object naming a template. The system SHALL NOT activate a set whose `errors` section has another key, a value without a template or a template that does not exist in the set, and SHALL report each problem. A set in a language without a document shell SHALL NOT declare error templates.

#### Scenario: Valid error templates
- **WHEN** a set declares `"errors": { "404": { "template": "@not-found" }, "default": { "template": "@error" } }` and contains both templates
- **THEN** the system activates the set

#### Scenario: Missing error template
- **WHEN** a set declares the error template `@not-found` for 404 and contains no such template
- **THEN** the system does not activate the set and names the status and the missing template

#### Scenario: Unknown key
- **WHEN** a set declares an error template under the key `notfound`
- **THEN** the system does not activate the set and names the key

#### Scenario: Set without error templates
- **WHEN** a set's manifest has no `errors` section
- **THEN** the system activates the set, and error answers fall back to the built-in error page
