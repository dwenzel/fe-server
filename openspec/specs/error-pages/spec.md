# error-pages Specification

## Purpose

Lets a site show its own page when a visitor requests an address that has no page, or when a page cannot be displayed, instead of a page of the server.

## Requirements

### Requirement: Error answers in HTML
When page delivery answers in HTML with an error status, the system SHALL use, in this order: the page the source names for that status, then the error template of the active set, then the built-in error page. It SHALL move to the next step when a step is not declared, its page is not stored, or it cannot be rendered.

#### Scenario: Page named by the source
- **GIVEN** the source names a stored page as the error page for 404, and the set declares an error template
- **WHEN** a visitor requests a path that matches no page
- **THEN** the system answers with the named page

#### Scenario: Nothing named by the source
- **GIVEN** the source names no error page, and the set declares an error template for 404
- **WHEN** a visitor requests a path that matches no page
- **THEN** the system answers with the set's error template

#### Scenario: Named page removed
- **GIVEN** the source names a page as the error page for 404, but that page is not stored
- **WHEN** a visitor requests a path that matches no page
- **THEN** the system answers with the set's error template, or with the built-in error page if the set declares none

#### Scenario: Neither named page nor set template
- **GIVEN** the source names no error page and the set declares no error template
- **WHEN** a visitor requests a path that matches no page
- **THEN** the system answers with the built-in error page

### Requirement: Error answers keep address and status
An error answer in HTML SHALL be delivered at the requested address, without a redirect, and SHALL carry the error status, including when it shows a page that the source named.

#### Scenario: Unknown address
- **GIVEN** the source names the page at `/not-found` as the error page for 404
- **WHEN** a visitor requests `/unknown`
- **THEN** the response to `/unknown` has status 404 and shows the content of `/not-found`
- **AND** the response is not a redirect

#### Scenario: Named page at its own address
- **GIVEN** the source names the page at `/not-found` as the error page for 404
- **WHEN** a visitor requests `/not-found`
- **THEN** the system delivers that page with status 200

### Requirement: Error pages named by the source
The system SHALL read the error pages from a shared document named `errors`, published per locale like any shared document. Each key SHALL be an HTTP status code from 400 to 599 and each value the id of a page. The system SHALL ignore keys and values of any other form.

#### Scenario: Error pages per locale
- **GIVEN** `errors` documents for `de-DE` and `en-US`, each naming a page for 404
- **WHEN** visitors request an unknown address below the German and below the English pages
- **THEN** each answer shows the page that the document of its locale names

#### Scenario: Malformed entry
- **GIVEN** an `errors` document with the entries `"404": "<id of a stored page>"` and `"missing": "<id>"`
- **WHEN** a visitor requests a path that matches no page
- **THEN** the system answers with the page named for 404 and ignores `missing`

#### Scenario: Document replaced
- **GIVEN** an `errors` document naming one page for 404
- **WHEN** the source replaces it with a document naming another page
- **THEN** the next unknown address shows the other page, without any page being published again

### Requirement: Context of an error answer
For an error answer to a request for an address, the system SHALL take the locale and the section from the nearest stored page above the requested address. If no page above it is stored, it SHALL take them from the root page; if there is no root page, the answer SHALL have no locale and no section.

#### Scenario: Unknown address below a language branch
- **GIVEN** a page with slug `en` and locale `en-US` below the root
- **WHEN** a visitor requests `/en/unknown/deeper`
- **THEN** the error answer uses the `errors` document, the shared data and the menus for `en-US` and for the section of the page `/en`

#### Scenario: Unknown address at the top
- **GIVEN** a root page with locale `de-DE`
- **WHEN** a visitor requests `/unknown`
- **THEN** the error answer uses the `errors` document, the shared data and the menus of the root

#### Scenario: No pages stored
- **GIVEN** no page is stored
- **WHEN** a visitor requests `/`
- **THEN** the system answers with status 404 and the set's error template or the built-in error page

### Requirement: Error answers disclose no internals
An error answer SHALL NOT contain stack traces, file paths, internal error messages or links to the API, whichever step produced it.

#### Scenario: Rendering failure
- **GIVEN** a page whose template fails to render
- **WHEN** a visitor requests that page
- **THEN** the answer has status 500 and contains no stack trace, no file path and no message of the failure

### Requirement: Error answers are not cached
The system SHALL NOT keep an error answer in the page cache, whichever step produced it.

#### Scenario: Named error page requested twice
- **GIVEN** the source names an error page for 404
- **WHEN** a visitor requests the same unknown address twice
- **THEN** both answers have status 404 and neither is served from the cache

### Requirement: Error answers in JSON
When page delivery answers in JSON with an error status, the system SHALL answer with a JSON error object as before, and SHALL NOT use a named page or a set template.

#### Scenario: Unknown address requested as JSON
- **GIVEN** the source names an error page for 404
- **WHEN** a client requests an unknown address with `Accept: application/json`
- **THEN** the system responds with status 404 and a JSON error object
