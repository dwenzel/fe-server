# template-rendering Specification

## Purpose

Rendering turns a stored page or item into an HTML document. This spec describes the behaviour of the prototype as built. Templates are part of the server's own source tree.

## Requirements

### Requirement: Bundled templates in several template languages
The system SHALL render with templates shipped in its own source tree, available in Handlebars, Pug and Mustache.

#### Scenario: Default language
- **WHEN** a page is rendered and nothing selects another language
- **THEN** the system uses the Handlebars templates

### Requirement: Template language selection
The system SHALL select the template language in this order: the `engine` query parameter, the `preferredEngine` property of the content, the language configured for the content's `type`, the file extension of the template name, and the default language.

#### Scenario: Engine parameter
- **WHEN** a client requests a page with `engine=pug`
- **THEN** the system renders the page with the Pug templates

#### Scenario: Unknown engine parameter
- **WHEN** a client requests a page with an `engine` value that is not enabled
- **THEN** the system continues with the next rule in the order

### Requirement: Template selection
The system SHALL use the template named in the `template` property of the content if present. Otherwise it SHALL use the template configured for the content's `type`, and the default template for pages or items if none is configured.

#### Scenario: Explicit template
- **WHEN** a page document names a template
- **THEN** the system renders the page with that template

#### Scenario: No template and no type
- **WHEN** a page document names neither a template nor a type
- **THEN** the system renders the page with the default page template

### Requirement: Data available to page templates
The system SHALL pass the stored page document to the template and SHALL add: a `meta` object with title, description and keywords taken from the page metadata, with the page name as fallback title; the request path, query and parameters; the parent page of a non-root page; and the complete page tree starting at the root, in which the current page is marked.

#### Scenario: Title fallback
- **WHEN** a page without a metadata title is rendered
- **THEN** the template receives the page name as `meta.title`

#### Scenario: Navigation data
- **WHEN** a page is rendered
- **THEN** the template receives the page tree from the root page down, with child pages nested and the current page marked

### Requirement: Error pages
The system SHALL render an error page with the status code and message, and SHALL fall back to a minimal HTML fragment if the error template cannot be rendered.

#### Scenario: Error template unavailable
- **WHEN** the error template fails to render
- **THEN** the system responds with a minimal HTML fragment containing the status code and message
