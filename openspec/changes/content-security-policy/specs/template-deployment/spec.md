## ADDED Requirements

### Requirement: Content security policy in the manifest
The manifest of a set MAY declare `contentSecurityPolicy`, an object of directive names and lists of sources. The system SHALL not activate a set whose policy names an unknown directive, gives a directive no list of non-empty strings, or contains a source with a semicolon or a comma, and SHALL report the directive.

#### Scenario: Policy declared
- **WHEN** a set declares `default-src: ["'self'"]`, `script-src: ["'self'", "https://cdn.example.org"]` and `frame-src: ["https://video.example.org"]`
- **THEN** the system activates the set

#### Scenario: Unknown directive
- **WHEN** a set declares a directive `scripts-src`
- **THEN** the system does not activate the set and names the directive

#### Scenario: Source that would end the directive
- **WHEN** a source of `img-src` is `'self'; script-src *`
- **THEN** the system does not activate the set and names `img-src`
