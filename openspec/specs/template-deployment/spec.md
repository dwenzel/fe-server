# template-deployment Specification

## Purpose

A template set is what a frontend project deploys to a server instance: templates, the type definitions that describe the data they need, static files, and a manifest. Deploying a set does not involve the content source.

## Requirements

### Requirement: Template set
The system SHALL render with exactly one active template set. A set SHALL consist of a manifest, templates, type definitions and static files. The manifest SHALL state the set's name, its version, its default template language, the public path of its static files, the styles and scripts every page loads, the shell template, and the names of shared data.

#### Scenario: Set with all parts
- **WHEN** a set with a complete manifest, templates, type definitions and static files is activated
- **THEN** the system renders pages with its templates and validates content against its type definitions

#### Scenario: Manifest incomplete
- **WHEN** a set's manifest lacks the name, the version or the template language
- **THEN** the system does not activate the set and reports the missing entries

### Requirement: A project supplies its set by configuration
The system SHALL take the location of the template set from its configuration, so that a project can run an unmodified release of the server with its own set.

#### Scenario: Set outside the server's source tree
- **GIVEN** a released server and a template set in a directory outside it
- **WHEN** the server is started with that directory configured as set location
- **THEN** the set is validated and activated without any change to the server's files

### Requirement: Deployment without the content source
The system SHALL take a template set from a location on the instance that the frontend's deployment writes to. Activating a set SHALL NOT require a change to, or a deployment of, the content source.

#### Scenario: New frontend version
- **GIVEN** content has been published
- **WHEN** a new version of the template set is deployed and activated
- **THEN** the published content is rendered with the new templates without being published again

### Requirement: Validation before activation
The system SHALL validate a set before activating it: the engine of the set's template language is installed, the type definitions form a valid set, every type with delivery mode `template` names a template that exists, every template handle is unique within the set, and every template compiles. All problems found SHALL be reported together.

#### Scenario: Type names a missing template
- **WHEN** a set contains a type definition whose template does not exist in the set
- **THEN** the system does not activate the set and names the type and the missing template

#### Scenario: Duplicate handle
- **WHEN** two templates of a set have the same handle
- **THEN** the system does not activate the set and names both files

#### Scenario: Template with a syntax error
- **WHEN** a template of the set does not compile
- **THEN** the system does not activate the set and reports the template and the error

#### Scenario: Engine of the set's language not installed
- **GIVEN** the Mustache library is not installed with the server
- **WHEN** a set whose manifest declares the language `mustache` is validated
- **THEN** the system does not activate the set and reports that the language needs the package `mustache`, which is not installed

### Requirement: Activation
The system SHALL activate a set when the server starts and on an authenticated activation request. A request in progress SHALL be answered entirely with the set that was active when it began. If validation fails, the previously active set SHALL stay active.

#### Scenario: Activation while serving
- **WHEN** a set is activated while requests are being served
- **THEN** every response is rendered entirely with either the old or the new set

#### Scenario: Failed activation
- **GIVEN** a set is active
- **WHEN** activation of another set fails validation
- **THEN** the system keeps rendering with the active set and reports the problems to the caller

#### Scenario: No valid set at start
- **WHEN** the server starts and the configured set fails validation
- **THEN** the system activates the default set shipped with the server and logs the problems

### Requirement: Active set is identifiable
The system SHALL report the name and version of the active set on the public version endpoint.

#### Scenario: Source checks the frontend version
- **WHEN** a client requests the version endpoint
- **THEN** the response contains the name and version of the active template set

### Requirement: Compatibility report
The system SHALL report, on activation, which stored pages and items are not valid against the type definitions of the new set. Incompatible content SHALL NOT prevent activation.

#### Scenario: Schema gained a required property
- **GIVEN** stored items of a type
- **WHEN** a set is activated whose schema for that type requires a property those items lack
- **THEN** the set becomes active
- **AND** the activation result lists the affected items with the violation

### Requirement: Sets contain no executable code
The system SHALL NOT execute program code from a template set. Helpers available to templates are provided by the server.

#### Scenario: Set contains script files beside templates
- **WHEN** a set contains program files among its templates
- **THEN** the system does not load or run them

### Requirement: Menus in the manifest
The manifest of a set MAY declare named menus of the kind `tree`, `breadcrumb`, `list` or `languages`, with options for their start or list, extent, hidden pages in breadcrumbs, the shape of entries, a least number of entries and fixed values. A `languages` menu takes only the last three. The system SHALL not activate a set with an invalid menu declaration, including an option of another kind, and SHALL report the menu and the problem.

#### Scenario: Menus declared
- **WHEN** a set declares a tree menu starting at the section with depth 2, a breadcrumb starting at the root, a list menu showing the list `footer` and a languages menu
- **THEN** the system activates the set

#### Scenario: Unknown kind
- **WHEN** a set declares a menu of a kind other than `tree`, `breadcrumb`, `list` or `languages`
- **THEN** the system does not activate the set and reports the menu's name

#### Scenario: Unknown field
- **WHEN** a menu renames a field that entries do not have
- **THEN** the system does not activate the set and reports the menu's name and the field

#### Scenario: Option of the other kind
- **WHEN** a breadcrumb menu states a depth, a tree menu states the level it begins at, a list menu states where it starts, or a languages menu states where it starts or a depth
- **THEN** the system does not activate the set and reports the menu's name and the option

#### Scenario: Breadcrumb that skips hidden pages
- **WHEN** a breadcrumb menu states `hidden: skip`
- **THEN** the system activates the set

#### Scenario: Invalid value for hidden pages
- **WHEN** a breadcrumb menu states `hidden: drop`, or a tree menu states `hidden`
- **THEN** the system does not activate the set and reports the menu's name and the option

#### Scenario: Language switch in another shape
- **WHEN** a languages menu wraps its entries under `languages`, states `minEntries: 2`, the values `{ available: true }`, and renames `language` to `twoLetterIsoCode`
- **THEN** the system activates the set

### Requirement: Email protection in the manifest
The system SHALL accept in a manifest an optional `emailProtection` entry. When present, it switches on protection of email links, and MAY state the shift (an integer from 1 to 9, default 1), the text that replaces `@` in visible addresses, and the text that replaces their last dot. The system SHALL NOT activate a set whose `emailProtection` entry is malformed.

#### Scenario: Protection switched on
- **WHEN** a set whose manifest has `emailProtection` with the shift 1 and `(at)` for `@` is activated
- **THEN** the set is active and its documents carry protected email links

#### Scenario: Malformed entry
- **WHEN** a set whose manifest has `emailProtection` with the shift 0 or a replacement that is not text is validated
- **THEN** the set is not activated and the report names the entry

### Requirement: Search section in the manifest
The manifest of a set MAY declare a search section: per page and item type the fields that go into the index and the index field each fills (title, text, summary, date, image or a named filter field), the fields whose files are indexed, the filters a query may use, the fields returned with hits, and the page type of results pages. The system SHALL NOT activate a set whose search section names an unknown type or a field its type does not define, and SHALL report each problem.

#### Scenario: Valid search section
- **WHEN** a set declares a search section that maps the `title` and `bodytext` fields of its types and names `search-results` as results type
- **THEN** the system activates the set

#### Scenario: Unknown field
- **WHEN** a set's search section maps the field `body` of a type that defines no field `body`
- **THEN** the system does not activate the set and names the type and the field

### Requirement: Engines come from the installation
The system SHALL load a template engine only from the libraries installed with the server: its own packages, and the directory `engines/` of its installation. It SHALL NOT load an engine, or any other program code, from the directory of a template set or its bundle.

#### Scenario: Set brings its own engine
- **GIVEN** the Pug library is not installed with the server
- **WHEN** a set in Pug is validated whose directory contains a copy of the Pug library
- **THEN** the system does not load that copy and reports that the package `pug` is not installed

#### Scenario: Engine installed after the start
- **GIVEN** the server runs with a Handlebars set and the Pug library is not installed
- **WHEN** the Pug library is installed and a set in Pug is activated through the activation request
- **THEN** the system loads the library and activates the set

### Requirement: Error templates in the manifest
The manifest of a set MAY declare error templates under `errors`: per HTTP status code from 400 to 599, or `default`, an object naming a template. The system SHALL NOT activate a set whose `errors` section has another key, a value without a template or a template that does not exist in the set, and SHALL report each problem. A set in a language without a document shell SHALL NOT declare error templates.

#### Scenario: Valid error templates
- **WHEN** a set declares `"errors": { "404": { "template": "@not-found" }, "default": { "template": "@error" } }` and contains both templates
- **THEN** the system activates the set

#### Scenario: Missing error template
- **WHEN** a set declares the error template `@not-found` for 404 and contains no such template
- **THEN** the system does not activate the set and names the status and the missing template

#### Scenario: Unknown key
- **WHEN** a set declares an error template under the key `notfound`
- **THEN** the system does not activate the set and names the key

#### Scenario: Set without error templates
- **WHEN** a set's manifest has no `errors` section
- **THEN** the system activates the set, and error answers fall back to the built-in error page

### Requirement: Set files in JSON or YAML
The system SHALL read the manifest of a set from `template-set.json`, `template-set.yaml` or `template-set.yml` in the set's directory, and each type definition from a `.json`, `.yaml` or `.yml` file in `types/`. A set MAY use both formats. Data read from YAML SHALL be checked exactly like the same data read from JSON.

#### Scenario: Manifest and types in YAML
- **WHEN** a set with `template-set.yaml` and type definitions in `.yaml` files is validated
- **THEN** the system activates it as it would the same set in JSON, and the list of types is the same

#### Scenario: Mixed formats
- **WHEN** a set has `template-set.json` and some type definitions in `.json` and others in `.yml` files
- **THEN** the system reads all of them and activates the set

#### Scenario: No manifest in any format
- **WHEN** a set's directory holds none of the three manifest files
- **THEN** the system does not activate the set and reports that the set has no manifest, naming the accepted file names

### Requirement: One file per definition
The system SHALL NOT activate a set in which two files would define the same thing, and validation SHALL name the files. This applies to more than one manifest file and to type files whose names differ only in the extension.

#### Scenario: Two manifests
- **WHEN** a set's directory holds both `template-set.json` and `template-set.yaml`
- **THEN** the system does not activate the set and names both files

#### Scenario: Same type file in two formats
- **WHEN** a set's `types/` directory holds `page-default.json` and `page-default.yaml`
- **THEN** the system does not activate the set and names both files

### Requirement: YAML is read as plain data
The system SHALL read YAML set files as plain data only: mappings, sequences, strings, numbers, booleans and null. Values that look like dates SHALL stay strings, custom tags SHALL NOT be accepted, and a duplicate key in a mapping SHALL be an error. Errors SHALL name the file and, for syntax errors, the line and column.

#### Scenario: YAML syntax error
- **WHEN** a type definition in YAML cannot be parsed
- **THEN** the system does not activate the set and reports the file, the line and the column of the error

#### Scenario: Date-like value stays text
- **WHEN** a YAML manifest states `version: 2026-12-26`
- **THEN** the version is the string `2026-12-26`

#### Scenario: Duplicate key
- **WHEN** a mapping in a YAML type definition contains the same key twice
- **THEN** the system does not activate the set and reports the file and the key

#### Scenario: Custom tag refused
- **WHEN** a YAML type definition contains a value with a custom tag such as `!include`
- **THEN** the system does not activate the set and reports the file and the position

### Requirement: Content security policy in the manifest
The manifest of a set MAY declare `contentSecurityPolicy`, an object of directive names and lists of sources. The system SHALL not activate a set whose policy names an unknown directive, gives a directive no list of non-empty strings, or contains a source with a semicolon or a comma, and SHALL report the directive.

#### Scenario: Policy declared
- **WHEN** a set declares `default-src: ["'self'"]`, `script-src: ["'self'", "https://cdn.example.org"]` and `frame-src: ["https://video.example.org"]`
- **THEN** the system activates the set

#### Scenario: Unknown directive
- **WHEN** a set declares a directive `scripts-src`
- **THEN** the system does not activate the set and names the directive

#### Scenario: Source that would end the directive
- **WHEN** a source of `img-src` is `'self'; script-src *`
- **THEN** the system does not activate the set and names `img-src`

### Requirement: Least number of entries and fixed values in the manifest
The least number of entries of a menu (`minEntries`) SHALL be a positive integer. Fixed values (`values`) SHALL be an object whose values are text, numbers or booleans, SHALL be declared only for a menu that wraps its entries, and SHALL NOT use the name under which the entries are wrapped. The system SHALL not activate a set that breaks one of these rules, and SHALL report the menu and the option or the value's name.

#### Scenario: Invalid least number of entries
- **WHEN** a menu states `minEntries` as 0, as -1, as 1.5 or as text
- **THEN** the system does not activate the set and reports the menu's name and the option

#### Scenario: Values without wrapped entries
- **WHEN** a menu states values but does not wrap its entries
- **THEN** the system does not activate the set and reports the menu's name and the option

#### Scenario: Values that clash with the entries
- **WHEN** a menu wraps its entries under `languages` and states a value named `languages`
- **THEN** the system does not activate the set and reports the menu's name and the value's name

#### Scenario: Value that is not plain
- **WHEN** a menu states values that are not an object, or a value that is an object, a list or null
- **THEN** the system does not activate the set and reports the menu's name and the option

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

### Requirement: Conditions and shared paths of views are checked
The system SHALL refuse to activate a set whose views use conditions outside filter parameters or together with `list`, `absent` outside filter parameters, placeholders of parameters that are not declared or are ignored, or a fallback with placeholders or outside the shared documents of the set. Each problem SHALL name the view and the option.

#### Scenario: Condition on a type parameter
- **GIVEN** a view whose parameter bound to the types maps a value to `{ from: { today: 0 } }`
- **WHEN** the set is validated
- **THEN** activation is refused, and the problem names the view and the parameter

#### Scenario: Placeholder of an undeclared parameter
- **GIVEN** a view with the shared part `{ path: "mediaLibrary.sites.{site}.settings" }` and no parameter `site`
- **WHEN** the set is validated
- **THEN** activation is refused, and the problem names the view, the shared key and `site`

### Requirement: Record pages in the manifest
The system SHALL check the record pages a manifest declares when the set is validated. It SHALL refuse to activate a set whose declaration names a type that is not a page type of the set, lacks `endpoint` or `key`, names an invalid endpoint name, gives `match` a value other than `whole`, `last` or `first`, gives an empty `separator`, or gives a `segment` that is not a valid slug. Each problem SHALL name the page type and the option.

#### Scenario: Unknown page type
- **GIVEN** a manifest whose `records` names the type `job`, which is an item type of the set
- **WHEN** the set is validated
- **THEN** activation is refused, and the problem names `job` and the option `records`

#### Scenario: Missing key
- **GIVEN** a record page declaration without `key`
- **WHEN** the set is validated
- **THEN** activation is refused, and the problem names the page type and `key`

#### Scenario: Set without record pages
- **GIVEN** a manifest without `records`
- **WHEN** the set is validated
- **THEN** no problem is reported for record pages and every address below a page is resolved as before

### Requirement: The name record is reserved
A set with record pages SHALL NOT use `record` as the name of shared data or of a menu; the system SHALL refuse to activate such a set and name `record`.

#### Scenario: Reserved name
- **GIVEN** a set with record pages that publishes shared data named `record`
- **WHEN** the set is validated
- **THEN** activation is refused, and the problem names `record`

### Requirement: Endpoints of record pages that the server does not configure
When a set is activated whose record page names an endpoint the server does not configure, the system SHALL log a warning naming the page type and the endpoint, activate the set, and answer the record addresses of such pages with 404.

#### Scenario: Endpoint not configured
- **GIVEN** a set whose record page names the endpoint `jobs`, and a server without that endpoint
- **WHEN** the set is activated
- **THEN** the server logs a warning naming the page type and `jobs`, and record addresses of such pages answer 404
