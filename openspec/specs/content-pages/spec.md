# content-pages Specification

## Purpose

Pages are the addressable units of content. A content source creates, replaces and deletes them through the backend API. This spec describes the behaviour of the prototype as built.

## Requirements

### Requirement: Page identity
The system SHALL identify every page by a UUID supplied by the client and SHALL reject a page without a valid UUID.

#### Scenario: Missing id
- **WHEN** a client creates a page without an `id`
- **THEN** the system responds with status 400

#### Scenario: Malformed id
- **WHEN** a client creates a page whose `id` is not a UUID
- **THEN** the system responds with status 400

### Requirement: Page hierarchy
The system SHALL organise pages as a tree with at most one root page. A root page SHALL have no parent and an empty or absent slug. A page marked as not being the root SHALL have a parent and a non-empty slug.

#### Scenario: Second root page
- **GIVEN** a root page exists
- **WHEN** a client creates another page with `isRoot` set to true and a different id
- **THEN** the system responds with status 400

#### Scenario: Root page with a parent or slug
- **WHEN** a client submits a page with `isRoot` set to true and a `parent` or a non-empty `slug`
- **THEN** the system responds with status 400

#### Scenario: Non-root page without parent or slug
- **WHEN** a client submits a page with `isRoot` set to false and no `parent` or no `slug`
- **THEN** the system responds with status 400

### Requirement: Slug format
The system SHALL accept a slug only if it consists of letters, digits, hyphens and underscores.

#### Scenario: Slug with other characters
- **WHEN** a client submits a page whose slug contains a slash, a dot or whitespace
- **THEN** the system responds with status 400

### Requirement: Page type and data
The system SHALL accept an optional `type` on a page and SHALL treat a page without one as type `default`. The page's `data` SHALL be validated against the schema of the page type.

#### Scenario: Typed page
- **WHEN** a client submits a page with a defined page type and data valid for it
- **THEN** the system stores the page

#### Scenario: Undefined page type
- **WHEN** a client submits a page whose type has no page type definition
- **THEN** the system responds with status 400

#### Scenario: Page without a type
- **WHEN** a client submits a page without a `type`
- **THEN** the system validates its data against the page type `default`

### Requirement: Page locale
The system SHALL accept an optional `locale` on a page, given as a language with an optional script and an optional region, such as `de`, `de-DE` or `zh-Hant-TW`, and SHALL store it in its canonical spelling. When the site is configured with a list of locales, the system SHALL accept only those. A page without a locale SHALL inherit the locale of its nearest ancestor that has one.

#### Scenario: Language branch
- **GIVEN** a page with slug `en` and locale `en-US` below the root
- **WHEN** a page without a locale is stored below it
- **THEN** the effective locale of that page is `en-US`

#### Scenario: Malformed locale
- **WHEN** a client submits a page whose locale is not a language with an optional script and region, such as `english` or `en_US`
- **THEN** the system responds with status 400

#### Scenario: Locale in another spelling
- **WHEN** a client submits a page with locale `de-de`
- **THEN** the system stores the locale as `de-DE`

#### Scenario: Locale the site does not have
- **GIVEN** a site configured with the locales `de-DE` and `en-US`
- **WHEN** a client submits a page with locale `fr-FR` or `de`
- **THEN** the system responds with status 400 and names the locales of the site

### Requirement: Page assets
The system SHALL accept an optional list of `assets` on a page. Each entry SHALL state whether it is a style or a script and where it is loaded from. The list is in addition to the assets every page of the frontend loads.

#### Scenario: Page with an application bundle
- **WHEN** a client submits a page whose assets name one script
- **THEN** the system stores the entry with the page

#### Scenario: Unknown asset kind
- **WHEN** a client submits an asset entry that is neither a style nor a script
- **THEN** the system responds with status 400

### Requirement: Page slots
The system SHALL accept `slots` on a page as defined for items in the `content-items` capability, with the slot names its page type defines. A page without slots has no items.

#### Scenario: Page with content
- **WHEN** a client submits a page with three embedded items in its slot `main`
- **THEN** the system stores the page and the three items

#### Scenario: Invalid embedded item
- **WHEN** a client submits a page with an embedded item whose data violates its type's schema
- **THEN** the system responds with status 400 and stores neither the page nor any of its items

### Requirement: Page creation
The system SHALL store a valid page submitted to the backend API and SHALL confirm with status 201 and the page id. The stored page is the submitted document as a whole, including properties the system does not know.

#### Scenario: Valid page
- **WHEN** a client creates a valid page
- **THEN** the system responds with status 201 and the id of the page
- **AND** the page is returned by later read requests

#### Scenario: Existing id
- **GIVEN** a page with a given id exists
- **WHEN** a client creates a page with the same id
- **THEN** the system replaces the stored page and responds with status 201

### Requirement: Page replacement
The system SHALL replace a stored page as a whole when a client updates it, and SHALL require the id in the address to match the id in the body.

#### Scenario: Update of an existing page
- **WHEN** a client updates an existing page with a valid body
- **THEN** the system responds with status 200 and stores the new document in place of the old one

#### Scenario: Unknown page
- **WHEN** a client updates a page that does not exist
- **THEN** the system responds with status 404

#### Scenario: Id mismatch
- **WHEN** the id in the address differs from the id in the body
- **THEN** the system responds with status 400

### Requirement: Page deletion
The system SHALL delete a stored page on request together with all items embedded in it, at any depth, and SHALL refuse to delete any page while it has child pages. Independent items the page referred to stay stored.

#### Scenario: Deleting a page
- **WHEN** a client deletes an existing page that has no child pages
- **THEN** the system responds with status 204
- **AND** no item embedded in that page remains stored
- **AND** independent items it referred to remain stored

#### Scenario: Root page with children
- **WHEN** a client deletes the root page while child pages exist
- **THEN** the system responds with status 400

#### Scenario: Other page with child pages
- **WHEN** a client deletes a page that is not the root while it has child pages
- **THEN** the system responds with status 400

#### Scenario: Unknown page
- **WHEN** a client deletes a page that does not exist
- **THEN** the system responds with status 404

### Requirement: Page navigation properties
A page MAY carry a `navigation` object with a menu title (`title`, a non-empty string), a flag that keeps it out of menus (`hidden`, a boolean), its order among its siblings (`position`, an integer), a flag that makes it the start of a section of the site (`section`, a boolean), and named menu lists (`menus`). The system SHALL reject a page whose `navigation` is not such an object or holds other properties, and SHALL store and deliver it with the page.

#### Scenario: Menu title and position
- **WHEN** a client writes a page with `navigation` holding a title and a position
- **THEN** the system stores the page and delivers it with that `navigation`

#### Scenario: Unknown navigation property
- **WHEN** a client writes a page whose `navigation` holds a property other than `title`, `hidden`, `position`, `section` or `menus`
- **THEN** the system rejects the page and names the property

### Requirement: Menu lists of a page
The `menus` of a page's navigation SHALL be an object of non-empty names and lists. An entry of a list SHALL name either a page by its id, optionally with its own title, or an address outside the site with a title, and MAY add further values in `values`. The system SHALL reject a page with an invalid list and report every violation with its location. It SHALL NOT require a referenced page to be stored.

#### Scenario: Footer list on the root
- **WHEN** a client writes the root page with a list `footer` of two page references and one link
- **THEN** the system stores the page and delivers it with that list

#### Scenario: Invalid entry
- **WHEN** a list entry has neither a page nor an address, or an address without a title
- **THEN** the system rejects the page and names the location of the entry

#### Scenario: Reference to a page not yet stored
- **WHEN** a list refers to a page that is published later
- **THEN** the system stores the page that carries the list

### Requirement: Translation of a page
A page MAY carry `translationOf`, the id of the page it is a translation of. A page and the pages whose `translationOf` names it SHALL form one translation group. The system SHALL reject a `translationOf` that is not a page id or that names the page itself, SHALL NOT require the named page to be stored, and SHALL store and deliver `translationOf` with the page.

#### Scenario: English translation of a German page
- **WHEN** a client writes a page with locale `en-US` and `translationOf` naming a German page
- **THEN** the system stores the page and delivers it with that `translationOf`

#### Scenario: Not an id
- **WHEN** a client writes a page whose `translationOf` is not in the form of a page id
- **THEN** the system responds with status 400 and names `translationOf`

#### Scenario: Translation of itself
- **WHEN** a client writes a page whose `translationOf` is its own id
- **THEN** the system responds with status 400 and names `translationOf`

#### Scenario: Original published later
- **WHEN** a translation is published before the page it names
- **THEN** the system stores the translation

### Requirement: Page cache lifetime
A page MAY carry a `cache` object with `maxAge`, a whole number of seconds from 0 to 31536000: how long browsers and other caches may keep the delivered page. The system SHALL reject a page whose `cache` is not such an object or holds other properties, naming the location, and SHALL store and deliver it with the page.

#### Scenario: Lifetime of a day
- **WHEN** a client writes a page with `cache: { maxAge: 86400 }`
- **THEN** the system stores the page and delivers it with that `cache`

#### Scenario: Invalid lifetime
- **WHEN** a client writes a page with `cache: { maxAge: -1 }` or `cache: { lifetime: 60 }`
- **THEN** the system rejects the page and names the location

#### Scenario: No lifetime
- **WHEN** a client writes a page without `cache`
- **THEN** the system stores the page, and its answers use the operator's default
