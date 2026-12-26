## ADDED Requirements

### Requirement: Set files in JSON or YAML
The system SHALL read the manifest of a set from `template-set.json`, `template-set.yaml` or `template-set.yml` in the set's directory, and each type definition from a `.json`, `.yaml` or `.yml` file in `types/`. A set MAY use both formats. Data read from YAML SHALL be checked exactly like the same data read from JSON.

#### Scenario: Manifest and types in YAML
- **WHEN** a set with `template-set.yaml` and type definitions in `.yaml` files is validated
- **THEN** the system activates it as it would the same set in JSON, and the list of types is the same

#### Scenario: Mixed formats
- **WHEN** a set has `template-set.json` and some type definitions in `.json` and others in `.yml` files
- **THEN** the system reads all of them and activates the set

#### Scenario: No manifest in any format
- **WHEN** a set's directory holds none of the three manifest files
- **THEN** the system does not activate the set and reports that the set has no manifest, naming the accepted file names

### Requirement: One file per definition
The system SHALL NOT activate a set in which two files would define the same thing, and validation SHALL name the files. This applies to more than one manifest file and to type files whose names differ only in the extension.

#### Scenario: Two manifests
- **WHEN** a set's directory holds both `template-set.json` and `template-set.yaml`
- **THEN** the system does not activate the set and names both files

#### Scenario: Same type file in two formats
- **WHEN** a set's `types/` directory holds `page-default.json` and `page-default.yaml`
- **THEN** the system does not activate the set and names both files

### Requirement: YAML is read as plain data
The system SHALL read YAML set files as plain data only: mappings, sequences, strings, numbers, booleans and null. Values that look like dates SHALL stay strings, custom tags SHALL NOT be accepted, and a duplicate key in a mapping SHALL be an error. Errors SHALL name the file and, for syntax errors, the line and column.

#### Scenario: YAML syntax error
- **WHEN** a type definition in YAML cannot be parsed
- **THEN** the system does not activate the set and reports the file, the line and the column of the error

#### Scenario: Date-like value stays text
- **WHEN** a YAML manifest states `version: 2026-12-26`
- **THEN** the version is the string `2026-12-26`

#### Scenario: Duplicate key
- **WHEN** a mapping in a YAML type definition contains the same key twice
- **THEN** the system does not activate the set and reports the file and the key

#### Scenario: Custom tag refused
- **WHEN** a YAML type definition contains a value with a custom tag such as `!include`
- **THEN** the system does not activate the set and reports the file and the position
