# Spec Delta

## ADDED Requirements

### Requirement: Template selection by type
The system SHALL render a page or item with the template its type definition names. Items whose type has the delivery mode `data` SHALL NOT be rendered as part of a page.

#### Scenario: Item with a template type
- **GIVEN** an item type whose definition names the template `@text`
- **WHEN** a page containing an item of that type is rendered
- **THEN** the item is rendered with `@text`

#### Scenario: Data item on a page
- **WHEN** a page containing an item with delivery mode `data` is rendered
- **THEN** the item produces no markup

#### Scenario: Content names a template
- **WHEN** a page or item document carries a `template` property
- **THEN** the property has no effect on template selection

### Requirement: Template handles
For sets written in Handlebars, the system SHALL address every template of the active set by a handle formed from `@` and the template's file name without extension, wherever the file is located in the set. A suffix beginning with `--` in a reference SHALL be ignored.

#### Scenario: Template in a subdirectory
- **GIVEN** a template file `text.hbs` in any subdirectory of the set
- **WHEN** a template or type definition refers to `@text`
- **THEN** the system uses that file

#### Scenario: Variant suffix
- **WHEN** a template refers to `@text--wide`
- **THEN** the system uses the template `@text`

#### Scenario: Unknown handle
- **WHEN** a template refers to a handle that does not exist in the set
- **THEN** rendering fails with an error naming the handle

### Requirement: Rendering one template from another
For sets written in Handlebars, the system SHALL let a template render another template by handle with a context it passes. If no context or an empty one is passed, the system SHALL use the value stored under the handle in the data of the page being rendered, or an empty context if there is none. If merging is requested, the passed context SHALL be merged over that value.

#### Scenario: Context passed
- **WHEN** a template renders `@headline` and passes an object
- **THEN** `@headline` is rendered with that object as its context

#### Scenario: No context and no default
- **WHEN** a template renders `@hint` without a context and the page data has no value under `@hint`
- **THEN** `@hint` is rendered with an empty context

#### Scenario: Merge
- **GIVEN** page data with a value under `@header`
- **WHEN** a template renders `@header` with a context and requests merging
- **THEN** `@header` is rendered with the stored value overlaid by the passed context

### Requirement: Layout inheritance
For sets written in Handlebars, the system SHALL let a template extend another template and replace or fill the named blocks that template defines.

#### Scenario: Page template extends a base layout
- **GIVEN** a base layout with a block `content`
- **WHEN** a page template extends it and supplies `content`
- **THEN** the output is the base layout with the supplied block in place of the default

#### Scenario: Block not supplied
- **WHEN** a template extends a layout without supplying one of its blocks
- **THEN** the block's default content is rendered

### Requirement: Item tree rendering
The system SHALL render the item tree of a page from the leaves upward. For each slot of a page or item, the type definition SHALL declare how the rendered children reach the parent's template: as one string of markup under a named key, or as a list under a named key with one entry per child holding that child's markup. Children SHALL appear in the order of the slot. A referenced item SHALL be rendered like an embedded one.

#### Scenario: Page content
- **GIVEN** a page type that binds the slot `main` as markup under the key `mainContent`
- **WHEN** a page with two items in `main` is rendered
- **THEN** the page template receives under `mainContent` the markup of both items in order

#### Scenario: Columns
- **GIVEN** an item type that binds the slot `left` as a list under the key `columnLeft`
- **WHEN** an item of that type with three children in `left` is rendered
- **THEN** its template receives under `columnLeft` a list of three entries, each holding the markup of one child

#### Scenario: Empty slot
- **WHEN** a slot has no items
- **THEN** the template receives an empty string or an empty list under the bound key

### Requirement: Selections in templates
The system SHALL hand a template the items picked by a selection as a list, in place of the selection in the template's data. Each entry SHALL hold the id, the type and the data of the picked item or page, and for a page also its metadata and path. The template of the item that holds the selection renders the entries.

#### Scenario: News list
- **GIVEN** a list item whose data holds a selection under `entries`
- **WHEN** a page containing the list is rendered
- **THEN** the list's template receives under `entries` the picked items in order and can render a teaser for each

#### Scenario: Empty selection
- **WHEN** a selection picks no items
- **THEN** the template receives an empty list

### Requirement: Shared data in every template
The system SHALL make the data named as shared in the manifest available in the context of every template, including templates rendered from other templates. A value passed explicitly SHALL take precedence over shared data of the same name.

#### Scenario: Labels in a nested template
- **GIVEN** shared data `lang` with interface labels
- **WHEN** a template three levels deep refers to a label
- **THEN** the label is rendered without any template having passed `lang` down

#### Scenario: Explicit value wins
- **WHEN** a context passed to a template has a key that is also a name of shared data
- **THEN** the template sees the passed value

### Requirement: Document shell
The system SHALL deliver a complete HTML document for a page. The shell template of the set SHALL receive the markup of the page template, the page metadata, the effective locale of the page, the styles and scripts of the set, and the assets of the page.

#### Scenario: Language and metadata
- **GIVEN** a page with effective locale `en-US` and a metadata title
- **WHEN** the page is rendered
- **THEN** the document's root element states the language and the document has that title

#### Scenario: Styles and scripts
- **WHEN** a page with one additional script in its assets is rendered
- **THEN** the document loads the styles and scripts of the set and the additional script

### Requirement: Rendering uses published data only
The system SHALL render with the data that was published and the shared data. It SHALL NOT substitute demonstration data, fixture data or default texts for missing values.

#### Scenario: Optional value missing
- **WHEN** an item lacks an optional value its template can show
- **THEN** the output contains nothing in its place

## MODIFIED Requirements

### Requirement: Bundled templates in several template languages
The system SHALL ship a default template set in its own source tree, with templates in Handlebars, Pug and Mustache, and SHALL render with it when no other set is active. The default set SHALL define the page type `default` with the slot `main` and no item types.

#### Scenario: Default language
- **WHEN** a page is rendered and nothing selects another language
- **THEN** the system uses the templates in the language the active set's manifest declares, which is Handlebars for the default set

#### Scenario: No set configured
- **WHEN** the server starts without a configured template set
- **THEN** the default set is active

#### Scenario: Items need a project's set
- **GIVEN** the default set is active
- **WHEN** a client writes an item
- **THEN** the system rejects it because its type is not defined

## REMOVED Requirements

### Requirement: Template selection
**Reason**: Replaced by "Template selection by type". A content source naming a template would tie it to the frontend's file names.
**Migration**: Give the page or item a type whose definition names the template.
