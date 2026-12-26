## ADDED Requirements

### Requirement: Translations reach the language menus
When the active set declares a languages menu, a republication of a stored page that changes its `translationOf` SHALL remove the cached pages of the translation group it leaves and of the group it joins. Pages of other groups SHALL stay cached. Publishing a new translation, removing one, or changing a page's path or locale already clears the whole cache, as "Writes clear the cache" states.

#### Scenario: Stored page becomes a translation
- **GIVEN** a German page delivered from the cache with a languages menu that lists only itself, and a stored English page that names no original
- **WHEN** the English page is republished with `translationOf` naming the German page
- **THEN** the next request for the German page lists the English page, and a cached page of another group is still delivered from the cache

#### Scenario: Translation moves to another group
- **WHEN** a page is republished with a `translationOf` that names a page of another group
- **THEN** the cached pages of both groups are removed

#### Scenario: New translation
- **WHEN** a new English translation of a cached German page is published
- **THEN** the next request for the German page lists the English page
