## ADDED Requirements

### Requirement: Language menus
A menu of the kind `languages` SHALL list the stored pages of the current page's translation group, the current page included, one entry per page. An entry SHALL hold the page's title, path and effective locale, and SHALL mark the current page. The entries SHALL be ordered by the site's configured locales, else by locale name.

#### Scenario: German page with an English translation
- **GIVEN** a German page and an English page whose `translationOf` names it, both stored
- **WHEN** the German page is rendered with a set that declares a languages menu
- **THEN** the menu lists the German page marked current and the English page with its path and locale `en-US`

#### Scenario: Rendered from the translation
- **WHEN** the English page of that group is rendered
- **THEN** the menu lists both pages, the English one marked current

#### Scenario: Translation not stored
- **GIVEN** a German page whose English translation has not been published
- **WHEN** the German page is rendered
- **THEN** the menu lists the German page only

#### Scenario: Two translations
- **GIVEN** a site configured with the locales `de-DE`, `en-US` and `fr-FR`, and a German page with an English and a French translation
- **WHEN** the French page is rendered
- **THEN** the menu lists the German, the English and the French page in that order, the French one marked current

### Requirement: Language menus follow the stored pages
The language menus of a request SHALL reflect every publication, republication and removal of a page completed before the request began, including a change of a page's `translationOf`, path or locale. While no page is published or removed and no set is activated, computing a language menu SHALL NOT read the stored pages.

#### Scenario: Translation published later
- **GIVEN** a German page rendered with a languages menu that lists only itself
- **WHEN** its English translation is published and the German page is rendered again
- **THEN** the menu lists both pages

#### Scenario: Translation removed
- **WHEN** the English translation is removed and the German page is rendered again
- **THEN** the menu lists only the German page

#### Scenario: Translation moved
- **WHEN** the English translation is published below another parent and the German page is rendered again
- **THEN** the English entry holds the new path
