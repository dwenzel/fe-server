## ADDED Requirements

### Requirement: Translations reach the language menus
When the active set declares a languages menu, a publication, republication or removal of a page that changes what the language menus of its translation group show SHALL remove the cached pages of that group, before and after the change. Pages of other groups SHALL stay cached.

#### Scenario: Translation published
- **GIVEN** a German page delivered from the cache with a languages menu that lists only itself
- **WHEN** its English translation is published
- **THEN** the next request for the German page lists the English page, and pages of other groups stay cached

#### Scenario: Translation moves to another group
- **WHEN** a page is republished with a `translationOf` that names a page of another group
- **THEN** the cached pages of both groups are removed
