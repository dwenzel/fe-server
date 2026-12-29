# search-index Specification

## Purpose

The search index lets a search engine answer full text searches over the published content: the server builds index documents from what it stores, as the template set configures, and keeps the engine up to date after every write and removal without making publishing depend on it.

## Requirements

### Requirement: Search is off without an engine
The system SHALL index nothing and SHALL answer search queries as unavailable when no search engine is configured or the active set declares no search section. Publishing and delivery SHALL behave as without search.

#### Scenario: No engine configured
- **GIVEN** no search engine is configured
- **WHEN** a client publishes a page of a type the set's search section names
- **THEN** the page is stored and delivered as usual and nothing is sent to an engine

### Requirement: Documents of pages
The system SHALL build one index document for every stored page whose type the active set's search section names and that has no `redirect`. The document SHALL carry the page's id, type, locale, address, the id of its section start page, and the fields the search section maps for that type.

#### Scenario: Page of an indexed type
- **GIVEN** the search section names the page type `article` with its `title` as title and `teaser` as summary
- **WHEN** a page of type `article` is published
- **THEN** the engine receives a document with the page's id, type `article`, its locale, its address, its section, its title and its summary

#### Scenario: Page of a type not named
- **WHEN** a page of a type the search section does not name is published
- **THEN** no document is built for it

#### Scenario: Redirect page
- **WHEN** a page of an indexed type is published with `redirect`
- **THEN** no document is built for it, and a document built for it before is removed

### Requirement: Text of a page's items
The text of a page's document SHALL include the mapped fields of the items in its item tree, at any depth, whose types the search section names. Shared data SHALL NOT be included. Rich text SHALL be reduced to its visible text, without markup.

#### Scenario: Text in nested items
- **GIVEN** the search section names the item type `text-media` with its field `bodytext`
- **WHEN** a page is published whose container item holds a `text-media` item with the body text `<p>Heat <b>pumps</b></p>`
- **THEN** the page's document contains the text `Heat pumps` and no markup

### Requirement: Documents of independent items
The system SHALL build one index document for every independent item whose type the search section names, with its id, type and mapped fields. As items carry no locale, such a document SHALL match queries in every locale. Such an item SHALL be found on its own, not as part of the pages that select it.

#### Scenario: News entry
- **GIVEN** the search section names the independent item type `news`
- **WHEN** a source publishes an independent `news` item
- **THEN** the engine receives a document for that item

### Requirement: Documents of files
The search section MAY name fields that refer to files whose text SHALL be indexed. For each managed file referred to by such a field in indexed content, the system SHALL send the file to an engine that can extract text, as a document of its own that names the content referring to it. Engines without text extraction SHALL index the file's name and title only.

#### Scenario: PDF download
- **GIVEN** the search section marks the field `file` of the item type `download` for file text, and the engine extracts text
- **WHEN** a page is published whose `download` item refers to a managed PDF
- **THEN** the engine receives the PDF as a document that names the page, and a search for a word in the PDF finds it

### Requirement: Documents follow writes and removals
After a page or an independent item is written, the system SHALL replace its document and the documents of its files. After it is removed, the system SHALL remove its document and the documents of files no indexed content refers to any longer. A page whose type is no longer indexed SHALL lose its document.

#### Scenario: Page removed
- **GIVEN** a page of an indexed type has been indexed
- **WHEN** a source unpublishes the page
- **THEN** the engine no longer finds the page

#### Scenario: Page moved
- **WHEN** an indexed page is published below another parent, which changes its address
- **THEN** its document carries the new address

### Requirement: Index updates never block publishing
The system SHALL send documents to the engine after the write has succeeded and been answered, in the background. A failing or unreachable engine SHALL NOT fail, delay or roll back a write.

#### Scenario: Engine down during a batch
- **GIVEN** the search engine is unreachable
- **WHEN** a source publishes a batch of pages
- **THEN** the batch succeeds as without search

### Requirement: Pending updates are kept and retried
The system SHALL keep pending index updates in durable storage until the engine has accepted them, retry them with growing intervals, and keep them across restarts. Several pending updates of the same document SHALL result in its latest state only. The number of pending updates and the time of the last failure SHALL be visible in the server's status.

#### Scenario: Engine back after an outage
- **GIVEN** pages were published while the engine was unreachable
- **WHEN** the engine becomes reachable again
- **THEN** the pending documents are sent and the pages are found, without publishing them again

#### Scenario: Restart with pending updates
- **WHEN** the server restarts while updates are pending
- **THEN** the updates are sent after the restart

### Requirement: Rebuilding the index
The backend API SHALL offer an authenticated action that rebuilds the index from the stored content: every document of the active set's search section is sent again and documents that no longer belong are removed. Activating a set whose search section differs from the previous one SHALL start a rebuild.

#### Scenario: New field mapped
- **GIVEN** a new set version maps an additional field of the page type `event`
- **WHEN** the set is activated
- **THEN** all `event` pages are indexed again with that field

### Requirement: Exchangeable engines
The system SHALL send documents and queries through an engine adapter chosen by configuration. It SHALL offer an adapter for Solr and a built-in adapter on the content database. The built-in engine SHALL support text search with prefixes, locales, filters and paging; features it lacks, such as stemming or file text, SHALL be reported in the server's status.

#### Scenario: Built-in engine
- **GIVEN** the built-in engine is configured
- **WHEN** pages are published and then searched for by the beginning of a word
- **THEN** the pages whose text has words with that beginning are found

#### Scenario: Unknown engine
- **WHEN** the server is started with an engine name it does not know
- **THEN** it does not start and names the setting

### Requirement: Search settings
The system SHALL take the engine, its address and index name, the credentials it needs, the retry limits and the limits of queries from its configuration, and SHALL reject invalid values at start, naming the setting. Credentials SHALL NOT appear in logs or in the status.

#### Scenario: Missing Solr address
- **WHEN** the server is started with the Solr engine and without its address
- **THEN** it does not start and names the missing setting
