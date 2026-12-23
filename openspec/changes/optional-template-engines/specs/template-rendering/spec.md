# Spec Delta

## MODIFIED Requirements

### Requirement: Bundled templates in several template languages
The system SHALL render with templates in Handlebars, Pug or Mustache, in the one language the active set declares in its manifest. Handlebars SHALL always be available. Pug and Mustache SHALL be available only when their library is installed with the server. The system SHALL ship a default template set in Handlebars in its own source tree and SHALL render with it when no other set is active. The default set SHALL define the page type `default` with the slot `main` and no item types.

#### Scenario: Default language
- **WHEN** a page is rendered
- **THEN** the system uses the templates in the language the active set's manifest declares, which is Handlebars for the default set

#### Scenario: Language named in the request
- **WHEN** a client requests a page with the query parameter `engine=pug` and the active set is a Handlebars set
- **THEN** the system renders the page with the Handlebars templates of the set, as without the parameter

#### Scenario: No set configured
- **WHEN** the server starts without a configured template set
- **THEN** the default set is active

#### Scenario: Items need a project's set
- **GIVEN** the default set is active
- **WHEN** a client writes an item
- **THEN** the system rejects it because its type is not defined

#### Scenario: Optional engine installed
- **GIVEN** the Pug library is installed with the server
- **WHEN** a set in Pug is active and a page is requested
- **THEN** the system renders the page with the set's Pug templates

#### Scenario: Handlebars without optional engines
- **GIVEN** neither the Pug nor the Mustache library is installed
- **WHEN** a set in Handlebars is active and a page is requested
- **THEN** the system renders the page as with all engines installed
