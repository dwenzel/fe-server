## ADDED Requirements

### Requirement: Views in the manifest
The system SHALL check the views a manifest declares when the set is validated, and SHALL refuse to activate a set whose views break the rules of views, of selections or of selection bindings, or name types or shared documents the set does not have. Each problem SHALL name the view and the option.

#### Scenario: Undefined type in a value map
- **GIVEN** a manifest whose view `media` maps the parameter value `304` to the type `press-release`, which the set does not define
- **WHEN** the set is validated
- **THEN** activation is refused, and the problem names the view `media`, the parameter and the type

#### Scenario: Colliding answer keys
- **GIVEN** a view whose `answer` names `data` both for the entries and in `values`
- **WHEN** the set is validated
- **THEN** activation is refused, and the problem names the view and the key `data`

#### Scenario: Limit above the maximum
- **GIVEN** a view with `limit: 5000` and `VIEW_MAX_ITEMS` of 2000
- **WHEN** the set is validated
- **THEN** activation is refused, and the problem names the view and `limit`

#### Scenario: Set without views
- **GIVEN** a manifest without `views`
- **WHEN** the set is validated
- **THEN** no problem is reported for views and no `/views/` path answers other than 404
