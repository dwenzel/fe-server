# publishing Specification

## Purpose

Publishing is how a content source brings content to a target. A publishing action is self-contained: after it succeeds, the target can deliver the content without asking the source for anything.

## Requirements

### Requirement: Publication of a page with its items
The system SHALL accept, as one publication, a page document with its slots and all items embedded in them. After a publication is accepted, the target SHALL hold exactly the embedded items the publication contained for that page.

#### Scenario: First publication
- **WHEN** a source publishes a page with three embedded items, one of which has two embedded items of its own
- **THEN** the system responds with success
- **AND** the page and all five items are stored

#### Scenario: Republication with fewer items
- **GIVEN** a page published with three embedded items
- **WHEN** the source publishes the page again with two of them
- **THEN** the third item is no longer stored

#### Scenario: Republication is idempotent
- **WHEN** a source sends the same publication twice
- **THEN** the stored state after the second is the same as after the first

### Requirement: Publication of an independent item
The system SHALL accept, as one publication, an independent item with its slots and the items embedded in them. Publishing or removing an independent item SHALL take effect wherever the item is referenced or picked by a selection, without any page being published again.

#### Scenario: News entry
- **GIVEN** pages with lists that select items of type `news`
- **WHEN** a source publishes a new independent item of that type
- **THEN** the lists whose selections match show the item

#### Scenario: Page refers to an item of the same batch
- **WHEN** a batch contains a page with a reference to an independent item and that item, in any order
- **THEN** both are applied

### Requirement: Publications are atomic
The system SHALL validate a publication completely before changing anything and SHALL either apply all of it or none of it. A rejection SHALL list every violation with the id of the page or item concerned.

#### Scenario: One invalid item
- **GIVEN** a published page
- **WHEN** a source republishes it with ten items, one of which has data that violates its type's schema
- **THEN** the system rejects the publication and names that item and the violation
- **AND** the page and its items are stored as before

#### Scenario: Visitor during publication
- **WHEN** a visitor requests a page while a publication of that page is being applied
- **THEN** the visitor receives either the state before or the state after, never a mixture

### Requirement: Parent pages
The system SHALL accept a publication only if the parent of the page is stored on the target or is part of the same batch.

#### Scenario: Parent not published
- **WHEN** a source publishes a page whose parent is not stored and not in the same batch
- **THEN** the system rejects the publication and names the missing parent

### Requirement: Batches
The system SHALL accept a batch of publications of pages and independent items and of removals in one request, SHALL apply the entries in an order in which parent pages precede their children and independent items precede the content that refers to them, and SHALL report for each entry whether it was applied or why it was rejected. A rejected entry SHALL NOT prevent independent entries from being applied.

#### Scenario: Parent and child in one batch
- **WHEN** a batch contains a page and its parent in any order
- **THEN** both are applied

#### Scenario: One entry fails
- **WHEN** a batch of five publications contains one that is invalid
- **THEN** four are applied and the response reports the fifth with its violations

#### Scenario: Child of a rejected parent
- **WHEN** a batch contains a new page that is rejected and a child page of it
- **THEN** the child is rejected as well, with the missing parent as reason

### Requirement: Unpublishing
The system SHALL remove a page and the items embedded in it when a source unpublishes it, and SHALL refuse while the page has child pages unless they are removed in the same batch.

#### Scenario: Unpublishing a leaf page
- **WHEN** a source unpublishes a page without child pages
- **THEN** the page and its embedded items are removed and its path answers with status 404

#### Scenario: Unpublishing a branch in one batch
- **WHEN** a batch removes a page and all pages below it
- **THEN** all of them are removed

### Requirement: Shared data
The system SHALL accept named documents of shared data, independent of any page, and SHALL make them available to the templates of every page. Replacing a shared document SHALL take effect for all pages without publishing them again.

#### Scenario: Navigation changes
- **GIVEN** pages rendered with a shared document `navigation`
- **WHEN** a source replaces `navigation`
- **THEN** every page delivered afterwards shows the new navigation

#### Scenario: Shared data per locale
- **GIVEN** shared documents `labels` published for the locales `de-DE` and `en-US`
- **WHEN** a page with effective locale `en-US` is rendered
- **THEN** its templates receive the `en-US` document

#### Scenario: Missing shared data
- **WHEN** a page is rendered and a shared document named by the template set has not been published
- **THEN** the templates receive an empty object under that name

### Requirement: Target identity
The system SHALL be configured with the name of the target it serves and SHALL report it on the version endpoint. If a publication or batch states an intended target, the system SHALL refuse it unless the name matches.

#### Scenario: Preview content sent to production
- **GIVEN** an instance configured as target `production`
- **WHEN** a source sends a batch stating the target `preview`
- **THEN** the system rejects the whole batch with status 409 and applies nothing

#### Scenario: No target stated
- **WHEN** a publication states no target
- **THEN** the system processes it

### Requirement: Publication status
The system SHALL record for every stored page and every independent item when it was last published and a fingerprint of the published content, and SHALL let a source read this for all of them in one request.

#### Scenario: Source looks for outdated pages
- **WHEN** a source requests the publication status
- **THEN** the response lists every stored page and independent item with its id, the time of its last publication and the fingerprint

#### Scenario: Unchanged content
- **WHEN** a source publishes a page whose content is identical to what is stored
- **THEN** the fingerprint stays the same

### Requirement: Durable storage
The system SHALL keep pages, items and shared data across restarts of the server process.

#### Scenario: Restart
- **GIVEN** content has been published
- **WHEN** the server process is restarted
- **THEN** the same pages are delivered as before

#### Scenario: Interrupted publication
- **WHEN** the server process stops while a publication is being applied
- **THEN** after restart the page is stored either as before the publication or as after it
