# Spec Delta

## ADDED Requirements

### Requirement: Page selections follow changes of the page tree
A selection of pages by effective locale SHALL use the effective locale each page has at the time the selection is resolved, after every earlier write. This SHALL hold when a page is moved to another parent and when the locale of an ancestor is set, changed or removed.

#### Scenario: Page moved to another language branch
- **GIVEN** an article page below the branch with locale `de-DE`
- **WHEN** a client stores the page again with a parent below the branch with locale `en-US`, and pages of type `article` are then queried with the locale `en-US`
- **THEN** the page is picked, and a query with the locale `de-DE` no longer picks it

#### Scenario: Locale of a branch changed
- **GIVEN** a branch page with locale `de-DE` and article pages below it without a locale of their own
- **WHEN** a client stores the branch page again with locale `de-AT`
- **THEN** a query with the locale `de-AT` picks the article pages, and a query with the locale `de-DE` does not

#### Scenario: Locale of a branch removed
- **GIVEN** an article page whose effective locale `en-US` comes from its parent
- **WHEN** a client stores the parent again without a locale, in a site whose root has none
- **THEN** a query with the locale `en-US` no longer picks the article page
