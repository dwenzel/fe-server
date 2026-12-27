# template-rendering Specification

## Purpose

Rendering turns a stored page or item into an HTML document. This spec describes the behaviour of the prototype as built. Templates are part of the server's own source tree.

## Requirements

### Requirement: Bundled templates in several template languages
The system SHALL render with templates in Handlebars, Pug or Mustache, in the one language the active set declares in its manifest. Handlebars SHALL always be available. Pug and Mustache SHALL be available only when their library is installed with the server. The system SHALL ship a default template set in Handlebars in its own source tree and SHALL render with it when no other set is active. The default set SHALL define the page type `default` with the slot `main` and no item types.

#### Scenario: Default language
- **WHEN** a page is rendered
- **THEN** the system uses the templates in the language the active set's manifest declares, which is Handlebars for the default set

#### Scenario: Language named in the request
- **WHEN** a client requests a page with the query parameter `engine=pug` and the active set is a Handlebars set
- **THEN** the system renders the page with the Handlebars templates of the set, as without the parameter

#### Scenario: No set configured
- **WHEN** the server starts without a configured template set
- **THEN** the default set is active

#### Scenario: Items need a project's set
- **GIVEN** the default set is active
- **WHEN** a client writes an item
- **THEN** the system rejects it because its type is not defined

#### Scenario: Optional engine installed
- **GIVEN** the Pug library is installed with the server
- **WHEN** a set in Pug is active and a page is requested
- **THEN** the system renders the page with the set's Pug templates

#### Scenario: Handlebars without optional engines
- **GIVEN** neither the Pug nor the Mustache library is installed
- **WHEN** a set in Handlebars is active and a page is requested
- **THEN** the system renders the page as with all engines installed

### Requirement: Data available to page templates
For a set in Pug or Mustache, the system SHALL pass the stored page document to the page template and SHALL add a `meta` object from the page metadata, the request path, query and parameters, the parent page of a non-root page, and the page tree from the root. A page of a Handlebars set is rendered by type and receives its data as "Template selection by type" and "Document shell" describe.

#### Scenario: Meta object
- **WHEN** a page is rendered with a Pug or Mustache set
- **THEN** the template receives `meta` with title, description and keywords from the page metadata

#### Scenario: Title fallback
- **WHEN** a page without a metadata title is rendered with a Pug or Mustache set
- **THEN** the template receives the page name as `meta.title`

#### Scenario: Navigation data
- **WHEN** a page is rendered with a Pug or Mustache set
- **THEN** the template receives the page tree from the root page down, with child pages nested and the current page marked

### Requirement: Error pages
The system SHALL render an error page with the status code and message, and SHALL fall back to a minimal HTML fragment if the error template cannot be rendered. The built-in error page SHALL be a complete, neutral HTML document showing only the status and a short message. It SHALL NOT carry the name of the server, links to the API or a stack trace.

#### Scenario: Error template unavailable
- **WHEN** the error template fails to render
- **THEN** the system responds with a minimal HTML fragment containing the status code and message

#### Scenario: Built-in error page
- **GIVEN** neither the source nor the active set provides an error page
- **WHEN** a visitor requests a path that matches no page
- **THEN** the answer is an HTML document with the status 404 and a short message
- **AND** it contains no link to `/api/v1`, no server name as heading and no stack trace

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
The system SHALL hand a template the items picked by a selection as a list, in place of the selection in the template's data. Each entry SHALL hold the id, the type and the data of the picked item or page, and for a page also its metadata and path. The template of the item that holds the selection renders the entries. When the type definition binds the selection, the binding SHALL decide the key, the form and the shape of the entries instead.

#### Scenario: News list
- **GIVEN** a list item whose data holds a selection under `entries`
- **WHEN** a page containing the list is rendered
- **THEN** the list's template receives under `entries` the picked items in order and can render a teaser for each

#### Scenario: Empty selection
- **WHEN** a selection picks no items
- **THEN** the template receives an empty list

#### Scenario: Selection without a binding
- **GIVEN** a type definition that declares `entries` as a selection and states no binding for it
- **WHEN** an item of that type is rendered
- **THEN** its template receives under `entries` entries with id, type and data, and for pages metadata and path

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

### Requirement: Values of children in list entries
For a slot bound as a list, the type definition MAY name further entry keys, each with a path to a value of the child: `id`, `type`, or `data` followed by property names. Each entry SHALL then hold those values under their keys beside the child's markup, and SHALL leave out a value the child lacks.

#### Scenario: Panel titles
- **GIVEN** an item type that binds the slot `panels` as a list under the key `items` with the entry key `renderedContent` and the entry value `label` from `data.header`
- **WHEN** an item of that type with two children in `panels` is rendered, one with a header and one without
- **THEN** its template receives under `items` two entries, each holding the child's markup under `renderedContent`, the first also its header under `label`, the second no `label`

#### Scenario: Entry values for a markup binding
- **WHEN** a type definition names entry values for a slot bound as markup
- **THEN** the type definition is rejected with a message naming the slot

#### Scenario: Path outside the child's id, type and data
- **WHEN** a type definition names an entry value with a path that does not start with `id`, `type` or `data`
- **THEN** the type definition is rejected with a message naming the slot

### Requirement: Menus of a page
When a page of a Handlebars set is rendered, the system SHALL compute every menu the manifest declares for that page and make it available in every template under the menu's name, as shared data. An entry SHALL hold the page's title, path and level, SHALL mark the current page and its ancestors, and in a tree SHALL hold the entries of the next level while the depth allows.

#### Scenario: Main menu
- **GIVEN** a tree menu starting at the root with depth 2
- **WHEN** a page on the second level is rendered
- **THEN** a template three levels deep finds the menu with the first-level pages and their children, the page's parent marked active and the page marked active and current

#### Scenario: Breadcrumb
- **WHEN** a page on the third level is rendered with a breadcrumb menu starting at the root
- **THEN** the breadcrumb lists the root, the two pages above and the page itself, the last marked current

#### Scenario: Field names of the set
- **GIVEN** a tree menu of depth 2 that wraps its entries under `pages` and renames `path` to `link` and `level` to `lvl`
- **WHEN** a page is rendered
- **THEN** the templates find the first-level entries under `pages` with `link` and `lvl`, and each entry's `children` as a plain list whose entries also have `link` and `lvl`

#### Scenario: Levels from 0
- **GIVEN** a tree menu with the first level numbered 0
- **WHEN** a page is rendered
- **THEN** the entries of the first level have level 0 and their children level 1

### Requirement: Menus of a section
A menu that starts at the section SHALL start at the nearest page above or at the current page that starts a section, or at the root if there is none. A tree starting there SHALL list the pages below that page; a breadcrumb SHALL begin with that page.

#### Scenario: Sub-site menu
- **GIVEN** a page below the root that starts a section, with pages below it, and a tree menu starting at the section
- **WHEN** a page inside the section is rendered
- **THEN** the menu lists the pages below the section's page, not the pages below the root

#### Scenario: Page outside every section
- **WHEN** a page that belongs to no section is rendered with a tree menu starting at the section
- **THEN** the menu lists the pages below the root

#### Scenario: Breadcrumb of a sub-site
- **GIVEN** a breadcrumb menu starting at the section
- **WHEN** a page two levels below the section's page is rendered
- **THEN** the breadcrumb lists the section's page, the page between and the page itself

### Requirement: Pages in menus
A tree SHALL list child pages by navigation position, pages without one after those with one in the order they were first stored, and at most the stated number of entries on its first level. It SHALL leave out pages marked hidden, with the pages below them. A breadcrumb SHALL leave out the entries above the level it begins at.

#### Scenario: Hidden page
- **WHEN** a page is marked hidden in its navigation properties
- **THEN** no tree lists it or the pages below it, and a breadcrumb of a page below it still lists it

#### Scenario: Limited first level
- **GIVEN** a tree menu of at most five entries
- **WHEN** the start page has seven visible child pages
- **THEN** the menu lists the first five in order

#### Scenario: Breadcrumb without the start page
- **GIVEN** a breadcrumb menu starting at the root and beginning at level 1
- **WHEN** a page on the second level is rendered
- **THEN** the breadcrumb lists the page on the first level and the page itself

### Requirement: Entries of a menu
The title of an entry SHALL be the page's navigation title, else its metadata title, else its name. An entry SHALL hold the further values of the page the menu names, and SHALL leave out a value the page lacks.

#### Scenario: Title fallback
- **WHEN** a page has no navigation title but a metadata title
- **THEN** its entry shows the metadata title

#### Scenario: Further value of a page
- **GIVEN** a tree menu that puts `data.subtitle` of a page into its entry as `subtitle`
- **WHEN** one listed page has a subtitle and another has none
- **THEN** the first entry holds the subtitle and the second holds no `subtitle`

### Requirement: List menus
A list menu SHALL take its entries from the list of its name carried by the nearest page at or above the current page, or be empty if there is none.

#### Scenario: Default footer
- **GIVEN** the root carries a list `footer` and a list menu shows it
- **WHEN** a page anywhere in the site is rendered
- **THEN** the menu lists the root's entries in their order

#### Scenario: Footer of a sub-site
- **GIVEN** the root and a page that starts a section both carry a list `footer`
- **WHEN** a page inside the section is rendered
- **THEN** the menu lists the section page's entries, and a page outside the section gets the root's entries

### Requirement: Entries of a list menu
An entry referring to a page SHALL hold its own title if it states one, else that page's title, and the page's path, and SHALL mark the current page and its ancestors, also for a page kept out of tree menus. An entry with an address SHALL hold its title and address and be marked external. The system SHALL leave out an entry whose page is not stored or cannot be reached, and SHALL add the values the entry carries.

#### Scenario: Current page in a list
- **WHEN** a hidden page that a list refers to is rendered
- **THEN** its entry in the list menu is marked current

#### Scenario: Title of a shortcut
- **GIVEN** a list entry that refers to the page "Press area" with the title "Press"
- **WHEN** a page is rendered
- **THEN** the entry shows "Press" and the path of "Press area"

#### Scenario: Removed page
- **WHEN** a page a list refers to is removed
- **THEN** the list menu leaves its entry out and keeps the others

#### Scenario: Link and values
- **GIVEN** a list with a link to an address outside the site and a page reference with the value `isSignLanguage`
- **WHEN** a page is rendered
- **THEN** the link's entry holds its title, the address and the external mark, and the page's entry holds `isSignLanguage`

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

### Requirement: Menus follow the stored pages
The menus of a request SHALL reflect every publication, republication and removal of a page that was completed before the request began, whether sent on its own or within a batch, and the menu declarations of the set active when the request began. While no page is published or removed and no set is activated, computing the menus of a request SHALL NOT read the stored pages.

#### Scenario: Page published
- **GIVEN** a tree menu starting at the root
- **WHEN** a page is published below the root and a page is rendered afterwards
- **THEN** the menu lists the new page

#### Scenario: Page republished
- **WHEN** a listed page is republished with another navigation title, or marked hidden, and a page is rendered afterwards
- **THEN** the menu shows the new title, or no longer lists the page

#### Scenario: Pages removed in a batch
- **WHEN** a batch removes a listed page with the pages below it and a page is rendered afterwards
- **THEN** the menu lists none of them

#### Scenario: Set activated
- **GIVEN** a set whose menu puts no further value of a page into its entries
- **WHEN** a set whose menu puts `data.subtitle` into its entries is activated and a page is rendered afterwards
- **THEN** the entries of pages with a subtitle hold it

#### Scenario: Unchanged pages
- **WHEN** two pages are rendered one after the other and no page is published or removed between them
- **THEN** computing the menus of the second request does not read the stored pages

#### Scenario: Items and shared data
- **WHEN** an independent item or a shared document is published between two requests
- **THEN** the menus of the second request are computed without reading the stored pages

### Requirement: Protected email links
When the active set switches on email protection, the system SHALL deliver every link to a `mailto:` address in a rendered HTML document with `href="#"`, the attribute `data-mailto-token` holding the `mailto:` address encrypted by the shift, and `data-mailto-vector` holding the shift. Other attributes of the link and documents of sets without email protection SHALL stay unchanged.

#### Scenario: Contact box
- **GIVEN** a set with email protection, shift 1 and `(at)` for `@`
- **WHEN** a page with a link `<a href="mailto:dev@example.org" class="c-link">dev@example.org</a>` is rendered
- **THEN** the document holds `<a href="#" class="c-link" data-mailto-token="nbjmup+efwAfybnqmf/psh" data-mailto-vector="1">dev(at)example.org</a>`

#### Scenario: Link in rich text
- **GIVEN** a set with email protection
- **WHEN** an item whose rich text contains a `mailto:` link with the text "write to us" is rendered
- **THEN** the link is protected and its text stays "write to us"

#### Scenario: Data stays plain
- **WHEN** the same page is requested as JSON
- **THEN** the address is delivered as published

#### Scenario: Set without protection
- **WHEN** a page with a `mailto:` link is rendered with a set that does not switch on email protection
- **THEN** the link is delivered as the template rendered it

### Requirement: Visible text of protected links
Where the visible text of a protected link is the address itself, the system SHALL show it with the replacements the manifest states for `@` and the last dot. Any other text SHALL stay as rendered.

#### Scenario: Address as text
- **GIVEN** a set with email protection, `(at)` for `@` and ` (dot) ` for the last dot
- **WHEN** a link whose text is `info@example.org` is protected
- **THEN** the link shows `info(at)example (dot) org`

### Requirement: Encryption of protected addresses
The system SHALL encrypt a protected `mailto:` address by moving each character within the ranges `+` to `:`, `@` to `Z` and `a` to `z` forward by the shift, wrapping within its range, and leaving other characters unchanged, so that moving them back by the shift restores the address.

#### Scenario: Wrapping at the end of a range
- **WHEN** the address `mailto:zz@example.org` is protected with shift 1
- **THEN** the token is `nbjmup+aaAfybnqmf/psh`

### Requirement: Leaving out values in templates
The system SHALL offer Handlebars templates a helper that gives an object without the properties it names, and one that gives an object with only the properties it names. The names SHALL be given as further arguments, as lists, or both. The object passed in SHALL stay unchanged. A value that is not an object SHALL give an empty object.

#### Scenario: Contact without email and phone
- **GIVEN** a list item whose data holds `hide` with `contactEmail` and `contactPhone`, and entries that each hold a name, a picture, an email address and a phone number
- **WHEN** its template renders each entry with the contact template, passing the entry without the properties named in `hide`
- **THEN** each contact shows name and picture, and no email address or phone number

#### Scenario: Same contact in another list
- **GIVEN** the same contact listed by a second list item with an empty `hide`
- **WHEN** the page with both lists is rendered
- **THEN** the second list shows the contact with all its parts

#### Scenario: Only named properties
- **WHEN** a template passes an object with only `title` and `firstName` picked
- **THEN** the receiving template sees those two properties and no others

#### Scenario: Not an object
- **WHEN** a template leaves out properties of a missing value
- **THEN** it passes an empty object and the page is delivered

### Requirement: Date formatting in templates
The system SHALL offer Handlebars templates a helper that formats a date or a date-time with an ICU/Unicode date pattern given in the call, such as `dd.MM.yyyy`, `EEEE` or `d. MMMM yyyy, HH:mm`. Names of months and weekdays SHALL be given in the effective locale of the page being rendered, or in a locale passed to the helper. The data handed to templates SHALL keep the values as published.

#### Scenario: Pattern from the call
- **GIVEN** a page with locale `de-DE` whose data holds the date `2027-03-12`
- **WHEN** its template formats the date with the pattern `EEEE, d. MMMM yyyy`
- **THEN** the page shows `Freitag, 12. März 2027`

#### Scenario: Pattern from shared labels
- **GIVEN** shared data `lang` holding the pattern `dd.MM.yyyy` under `dateFormat` for `de-DE` and `MM/dd/yyyy` for `en-US`
- **WHEN** templates of a German and an English page format the same date with the pattern taken from `lang`
- **THEN** the pages show `12.03.2027` and `03/12/2027`

### Requirement: Date values in templates
The system SHALL format a date without a time as that calendar day, and a date-time in the time zone the server is configured with. A value that is not a date or date-time in ISO 8601 SHALL render as an empty string.

#### Scenario: Date-time in the configured time zone
- **GIVEN** a server configured with the time zone `Europe/Berlin`
- **WHEN** a template formats `2027-03-12T17:30:00Z` with the pattern `HH:mm`
- **THEN** it shows `18:30`

#### Scenario: Not a date
- **WHEN** a template formats a value that is missing or not an ISO 8601 date
- **THEN** the helper renders nothing and the page is delivered

### Requirement: Comparing dates in templates
The system SHALL offer Handlebars templates a helper that tells whether two dates or date-times fall in the same year, the same month of the same year, or on the same day, as seen in the configured time zone. Templates compose ranges of dates from it and the date formatting.

#### Scenario: Range within a month
- **GIVEN** an event from `2027-03-12` to `2027-03-14`
- **WHEN** its template tests whether both dates share the month and formats the start with `d.` and the end with `d. MMMM yyyy`
- **THEN** the page can show `12.–14. März 2027`

#### Scenario: Range across years
- **WHEN** a template tests whether `2027-12-30` and `2028-01-02` share the year
- **THEN** the helper answers no

### Requirement: Shortening text in templates
The system SHALL offer Handlebars templates a helper that shortens a text to a given number of characters. When a suffix is given and the text is longer, the system SHALL cut it at the last word boundary within the length and append the suffix. Without a suffix the text SHALL be cut at exactly the length.

#### Scenario: Teaser text with suffix
- **WHEN** a template shortens a text of 300 characters to 200 with the suffix `...`
- **THEN** it shows the words that fit within 200 characters followed by `...`

#### Scenario: Short text
- **WHEN** a template shortens a text of 50 characters to 200 with a suffix
- **THEN** it shows the text unchanged and without the suffix

#### Scenario: Without suffix
- **WHEN** a template shortens a text to 40 characters without a suffix
- **THEN** it shows the first 40 characters

### Requirement: Building objects in templates
The system SHALL offer Handlebars templates a helper that returns its named arguments as a new object, so that a template can pass nested values to another template. The helper SHALL be nestable, and its values SHALL be any value, including the results of other helpers.

#### Scenario: Teaser with a kicker
- **GIVEN** a page entry whose data holds `teaser.headline`, `teaser.docType` and the date `2027-03-12` under `teaser.publicationDate`
- **WHEN** a template renders the teaser template with an object of `headline`, and a `kicker` object of `docType` and the date formatted with `dd.MM.yy`
- **THEN** the teaser template sees `headline`, `kicker.docType` and `kicker.publicationDate` as `12.03.27`

#### Scenario: Without arguments
- **WHEN** a template calls the helper without named arguments
- **THEN** it passes an empty object

### Requirement: Counting days between dates
The system SHALL offer Handlebars templates a helper that gives the number of calendar days from one date or date-time to another, as seen in the configured time zone. The number SHALL be negative when the second lies before the first. When either value is not a date or date-time in ISO 8601, the helper SHALL give no value.

#### Scenario: Event over three days
- **WHEN** a template counts the days from `2027-03-12` to `2027-03-14`
- **THEN** the helper gives 2

#### Scenario: Date-times near midnight
- **GIVEN** a server configured with the time zone `Europe/Berlin`
- **WHEN** a template counts the days from `2027-03-12T23:30:00Z` to `2027-03-13T00:30:00Z`
- **THEN** the helper gives 0

#### Scenario: Not a date
- **WHEN** a template counts the days to a missing value
- **THEN** the helper gives no value and the page is delivered

### Requirement: Formatting file sizes in templates
The system SHALL offer Handlebars templates a helper that formats a number of bytes as a size with the largest unit, of bytes, kilobytes, megabytes, gigabytes and terabytes, in which the size is at least one. The number and unit SHALL be written in the effective locale of the page being rendered or in a locale passed to the helper. When the value is not a number of zero or more, the helper SHALL render nothing.

#### Scenario: Size in a German page
- **GIVEN** a page with locale `de-DE` whose data holds the size `1294336`
- **WHEN** its template formats the size
- **THEN** the page shows `1,23 MB`

#### Scenario: Size in an English page
- **WHEN** a template of a page with locale `en-US` formats the size `1294336`
- **THEN** the page shows `1.23 MB`

#### Scenario: Small file
- **WHEN** a template of a page with locale `de-DE` formats the size `512`
- **THEN** the page shows `512 Byte`

#### Scenario: Not a size
- **WHEN** a template formats a missing value, a text or a negative number
- **THEN** the helper renders nothing and the page is delivered

### Requirement: Options of file size formatting
A unit SHALL be 1,024 of the next smaller one unless the call states 1,000. The number SHALL have at most two decimals unless the call states another number, without trailing zeros.

#### Scenario: Decimal units
- **WHEN** a template of a page with locale `en-US` formats the size `1500000` with units of 1,000
- **THEN** the page shows `1.5 MB`

#### Scenario: Fewer decimals
- **WHEN** a template of a page with locale `en-US` formats the size `1294336` with at most one decimal
- **THEN** the page shows `1.2 MB`

### Requirement: Key and form of a bound selection
A type definition MAY bind a selection property with a key and a form. The template SHALL receive what the selection picked under the key, or under the property's name when no key is stated, and not under the property's name otherwise. With the form `list`, the default, it SHALL receive all entries in order; with the form `one`, the first entry alone, and nothing when the selection picks nothing.

#### Scenario: Entries under another key
- **GIVEN** a list type that binds its selection `entries` with the key `records`
- **WHEN** a list picking three pages is rendered
- **THEN** its template receives the three entries under `records` and nothing under `entries`

#### Scenario: One picked page
- **GIVEN** a teaser type that binds its selection `picked` with the key `project` and the form `one`
- **WHEN** a teaser whose selection picks one page is rendered
- **THEN** its template receives under `project` that page's entry as an object, not a list

#### Scenario: Nothing picked for the form one
- **GIVEN** the same teaser type
- **WHEN** a teaser whose selection picks nothing is rendered
- **THEN** its template receives no value under `project`

### Requirement: Shape of the entries of a bound selection
A binding of a selection MAY shape each entry: from a base, an object at a path of the picked entry, and from entry values, each a key of the entry with a path to a value of the picked entry. A path SHALL be `id`, `type`, `path`, or `data` or `metadata` followed by property names. Entry values SHALL be set over the base; a value the picked entry lacks SHALL be left out. A binding with neither SHALL keep the unshaped entry.

#### Scenario: Teaser fields at the top of each entry
- **GIVEN** a list type whose selection binding states the base `data.teaser` and the entry value `url` from `path`
- **WHEN** a list picking a page whose `data.teaser` holds `headline` and `picture` is rendered
- **THEN** the entry holds `headline`, `picture` and `url`, and not `id`, `type` or `data`

#### Scenario: Value the picked page lacks
- **GIVEN** a binding with the entry value `subtitle` from `data.subtitle`
- **WHEN** a picked page has no `subtitle` in its data
- **THEN** its entry holds no `subtitle`

#### Scenario: Base that is not an object
- **GIVEN** a binding with the base `data.teaser`
- **WHEN** a picked page has no `teaser` or a `teaser` that is not an object
- **THEN** its entry holds only the entry values

#### Scenario: Entry value over the base
- **GIVEN** a binding with the base `data.teaser` and the entry value `headline` from `data.title`
- **WHEN** a picked page has a teaser headline and a title
- **THEN** its entry's `headline` is the title

### Requirement: Nested keys of entry values
An entry value of a bound selection or of a list slot MAY name a nested position with property names separated by dots. The system SHALL place the value there and SHALL create the objects on the way, keeping values already placed at them.

#### Scenario: Kicker object
- **GIVEN** a selection binding with the entry values `kicker.docType` from `data.teaser.docType` and `kicker.publicationDate` from `data.teaser.publicationDate`
- **WHEN** a picked page with both values is rendered
- **THEN** its entry holds `kicker` as an object with `docType` and `publicationDate`

#### Scenario: Nested key under a base object
- **GIVEN** a binding with the base `data.teaser` and the entry value `event.top` from `data.top`
- **WHEN** a picked page whose teaser holds `event` with a start date is rendered
- **THEN** its entry's `event` holds the start date and `top`, and the picked page's own data is unchanged

### Requirement: Base of list slot entries
A slot bound as a list MAY state a base, a path `data` or `data` followed by property names. Each entry SHALL then start from a copy of that object of the child; the child's markup and the entry values SHALL be set over it. A child whose value at the path is not an object SHALL get an entry without base values.

#### Scenario: Contact cards from shared items
- **GIVEN** a list type that binds the slot `contacts` as a list under the key `contacts` with the base `data`
- **WHEN** a list with two contact items in that slot is rendered
- **THEN** its template receives two entries, each holding the contact's data and its markup

#### Scenario: Base for a markup binding
- **WHEN** a type definition states a base for a slot bound as markup
- **THEN** the type definition is rejected with a message naming the slot

#### Scenario: Base outside the child's data
- **WHEN** a type definition states the base `id` for a list slot
- **THEN** the type definition is rejected with a message naming the slot

### Requirement: Bindings of selections in type definitions
The system SHALL reject a set of type definitions in which a selection binding names a property that the type does not declare as a selection, states a form other than `list` or `one`, an empty key, or a base or entry value with a path outside the allowed paths, or an entry value with an empty key or a key that is not property names separated by dots. The message SHALL name the type and the property. A derived type SHALL inherit the selection bindings of its base unless it states its own.

#### Scenario: Binding of a property that is no selection
- **WHEN** a type definition binds `title`, which its schema does not declare as a selection
- **THEN** the set of type definitions is rejected with a message naming the type and `title`

#### Scenario: Unknown form
- **WHEN** a type definition binds a selection with the form `first`
- **THEN** the set of type definitions is rejected with a message naming the type and the property

#### Scenario: Path outside the picked entry
- **WHEN** a selection binding states an entry value with the path `slots.main`
- **THEN** the set of type definitions is rejected with a message naming the type and the property

#### Scenario: Inherited binding
- **GIVEN** a list type with a selection binding and a type derived from it that states none
- **WHEN** a list of the derived type is rendered
- **THEN** its template receives the entries as the base type's binding shapes them

### Requirement: Bound selections in data delivery
Selection bindings SHALL apply to templates only. Content delivered as JSON SHALL hold its selections' entries unshaped.

#### Scenario: Item delivered as JSON
- **GIVEN** an item of a type that binds its selection `entries` with the key `records`
- **WHEN** a client requests the item as JSON
- **THEN** the response holds the selection and what it picked in the same form as for a type without a binding

### Requirement: Error templates in the shell
A set's error template SHALL be rendered within the set's document shell. It SHALL receive the status, the shared data and menus for the locale and section of the error answer, and the styles and scripts of the set. It SHALL NOT receive page data or an error message from the server.

#### Scenario: Error template of a set
- **GIVEN** a set whose manifest declares the error template `@not-found` for 404 and the shared data `lang`
- **WHEN** a visitor requests a path that matches no page below an English page
- **THEN** the answer is the shell with the markup of `@not-found`, the English `lang` document and the menus of that page's section
- **AND** the template receives the status 404

#### Scenario: Default error template of a set
- **GIVEN** a set that declares only a `default` error template
- **WHEN** rendering a page fails
- **THEN** the answer has status 500 and shows the `default` error template with the status 500

### Requirement: Named error pages render as their page
A page that the source names as an error page SHALL be rendered as it is at its own address: with its page type's template, its own locale, its shared data and its menus. Only the status of the answer SHALL differ.

#### Scenario: Error page with menus
- **GIVEN** a page named as the error page for 404, rendered at its own address with a breadcrumb menu
- **WHEN** a visitor requests a path that matches no page
- **THEN** the answer shows the same markup as the page at its own address, with status 404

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

### Requirement: Breadcrumbs without hidden pages
A breadcrumb that states `hidden: skip` SHALL leave out every page marked hidden in the part of the line it shows, the current page included, and keep the pages below them. It SHALL number the levels of the entries it shows consecutively and mark no entry current when the current page is left out. Without the option, a breadcrumb SHALL list hidden pages.

#### Scenario: Hidden page above
- **GIVEN** a breadcrumb menu starting at the root with `hidden: skip`
- **WHEN** a page on the third level is rendered whose parent on the second level is marked hidden
- **THEN** the breadcrumb lists the root, the page on the first level and the page itself, with consecutive levels, the last marked current

#### Scenario: Hidden current page
- **GIVEN** a breadcrumb menu starting at the root with `hidden: skip`
- **WHEN** a page marked hidden on the first level is rendered
- **THEN** the breadcrumb lists the root only, and no entry is marked current

#### Scenario: Skipping after the level it begins at
- **GIVEN** a breadcrumb menu starting at the root, beginning at level 1, with `hidden: skip`
- **WHEN** a page on the second level is rendered whose parent on the first level is marked hidden
- **THEN** the breadcrumb lists the page itself only

#### Scenario: Without the option
- **GIVEN** a breadcrumb menu starting at the root without `hidden`
- **WHEN** a page below a hidden page is rendered
- **THEN** the breadcrumb lists the hidden page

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
