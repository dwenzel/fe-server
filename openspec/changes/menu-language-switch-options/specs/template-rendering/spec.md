## MODIFIED Requirements

### Requirement: Menus without entries
A menu that wraps its entries under a key and has no entries SHALL be delivered as `null`, so that a template can test it as false. A menu that does not wrap its entries SHALL be an empty list. A menu that declares a least number of entries (`minEntries`) and has fewer entries on its first level SHALL be delivered as a menu without entries.

#### Scenario: Empty meta menu
- **GIVEN** a list menu that wraps its entries under `pages`, and a section page that carries an empty list
- **WHEN** a page inside the section is rendered
- **THEN** the templates find the menu as `null`, and a template that draws it only if it is set draws nothing

#### Scenario: Empty breadcrumb of an item
- **GIVEN** a breadcrumb menu that wraps its entries under `pages`
- **WHEN** an item is rendered by its id
- **THEN** the templates find the breadcrumb as `null`

#### Scenario: Language switch of an untranslated page
- **GIVEN** a languages menu that wraps its entries under `languages` and declares `minEntries: 2`
- **WHEN** a German page without a stored translation is rendered
- **THEN** the templates find the menu as `null`

#### Scenario: Language switch of a translated page
- **GIVEN** the same menu, and a German page with a stored English translation
- **WHEN** the German page is rendered
- **THEN** the menu holds both entries under `languages`

#### Scenario: Unwrapped menu with too few entries
- **GIVEN** a tree menu that does not wrap its entries and declares `minEntries: 3`
- **WHEN** a page is rendered whose menu has two entries on its first level
- **THEN** the templates find the menu as an empty list

### Requirement: Language menus
A menu of the kind `languages` SHALL list the stored pages of the current page's translation group, the current page included, one entry per page. An entry SHALL hold the page's title, path and effective locale, the language of that locale, and SHALL mark the current page. The language SHALL be the locale's primary language subtag in lower case. The entries SHALL be ordered by the site's configured locales, else by locale name.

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

#### Scenario: Language of an entry
- **GIVEN** a German page in `de-DE` and its English translation in `en-US`
- **WHEN** the German page is rendered with a languages menu
- **THEN** the German entry holds the language `de` and the English entry the language `en`

#### Scenario: Language renamed
- **GIVEN** a languages menu that renames `language` to `twoLetterIsoCode`, `path` to `link` and `current` to `active`
- **WHEN** a page with a translation is rendered
- **THEN** each entry holds `twoLetterIsoCode`, `link` and, for the current page, `active`, and none of the original names

## ADDED Requirements

### Requirement: Fixed values of a wrapped menu
A menu that wraps its entries under a key MAY declare fixed values. The object that wraps the entries SHALL carry each of them under its name, next to the entries. A menu delivered as `null` SHALL carry no values.

#### Scenario: Flag of a language switch
- **GIVEN** a languages menu that wraps its entries under `languages`, declares `minEntries: 2` and the values `{ available: true }`
- **WHEN** a page with a stored translation is rendered
- **THEN** the templates find the menu with `available` true and the two entries under `languages`, so a template that tests `available` draws the switch

#### Scenario: No translation
- **WHEN** a page of the same site without a stored translation is rendered
- **THEN** the templates find the menu as `null`, and a template that tests `available` of the menu draws nothing

#### Scenario: Values of another kind
- **GIVEN** a list menu that wraps its entries under `pages` and declares the values `{ variant: "compact" }`
- **WHEN** a page whose list has entries is rendered
- **THEN** the menu holds `variant` with the value `compact` next to `pages`
