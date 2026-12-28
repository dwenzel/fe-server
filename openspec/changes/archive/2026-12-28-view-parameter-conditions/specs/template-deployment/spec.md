## ADDED Requirements

### Requirement: Conditions and shared paths of views are checked
The system SHALL refuse to activate a set whose views use conditions outside filter parameters or together with `list`, `absent` outside filter parameters, placeholders of parameters that are not declared or are ignored, or a fallback with placeholders or outside the shared documents of the set. Each problem SHALL name the view and the option.

#### Scenario: Condition on a type parameter
- **GIVEN** a view whose parameter bound to the types maps a value to `{ from: { today: 0 } }`
- **WHEN** the set is validated
- **THEN** activation is refused, and the problem names the view and the parameter

#### Scenario: Placeholder of an undeclared parameter
- **GIVEN** a view with the shared part `{ path: "mediaLibrary.sites.{site}.settings" }` and no parameter `site`
- **WHEN** the set is validated
- **THEN** activation is refused, and the problem names the view, the shared key and `site`
