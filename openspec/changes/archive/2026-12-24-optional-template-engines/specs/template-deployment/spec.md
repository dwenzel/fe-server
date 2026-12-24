# Spec Delta

## MODIFIED Requirements

### Requirement: Validation before activation
The system SHALL validate a set before activating it: the engine of the set's template language is installed, the type definitions form a valid set, every type with delivery mode `template` names a template that exists, every template handle is unique within the set, and every template compiles. All problems found SHALL be reported together.

#### Scenario: Type names a missing template
- **WHEN** a set contains a type definition whose template does not exist in the set
- **THEN** the system does not activate the set and names the type and the missing template

#### Scenario: Duplicate handle
- **WHEN** two templates of a set have the same handle
- **THEN** the system does not activate the set and names both files

#### Scenario: Template with a syntax error
- **WHEN** a template of the set does not compile
- **THEN** the system does not activate the set and reports the template and the error

#### Scenario: Engine of the set's language not installed
- **GIVEN** the Mustache library is not installed with the server
- **WHEN** a set whose manifest declares the language `mustache` is validated
- **THEN** the system does not activate the set and reports that the language needs the package `mustache`, which is not installed

## ADDED Requirements

### Requirement: Engines come from the installation
The system SHALL load a template engine only from the libraries installed with the server: its own packages, and the directory `engines/` of its installation. It SHALL NOT load an engine, or any other program code, from the directory of a template set or its bundle.

#### Scenario: Set brings its own engine
- **GIVEN** the Pug library is not installed with the server
- **WHEN** a set in Pug is validated whose directory contains a copy of the Pug library
- **THEN** the system does not load that copy and reports that the package `pug` is not installed

#### Scenario: Engine installed after the start
- **GIVEN** the server runs with a Handlebars set and the Pug library is not installed
- **WHEN** the Pug library is installed and a set in Pug is activated through the activation request
- **THEN** the system loads the library and activates the set
