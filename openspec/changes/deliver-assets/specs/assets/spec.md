# Spec Delta

## Purpose

Assets are the files published content refers to. This capability defines how data refers to them, how they reach a target, and how image sizes are produced under the control of the frontend.

## ADDED Requirements

### Requirement: References to files
The system SHALL recognise two kinds of reference to a file in published data, where the type's schema allows them: an external address, and a managed asset identified by its content digest. A reference MAY carry further properties defined by the schema, such as an alternative text.

#### Scenario: External address
- **WHEN** an item is published with an external address as file reference
- **THEN** the system stores the reference unchanged and templates receive the address as published

#### Scenario: Managed asset
- **GIVEN** an asset held by the target
- **WHEN** an item is published with a reference to that asset
- **THEN** the system stores the reference and templates receive addresses on the target

### Requirement: Upload of originals
The system SHALL accept the upload of a file by an authenticated source, SHALL identify it by a digest of its content, and SHALL store it once however often it is uploaded.

#### Scenario: First upload
- **WHEN** a source uploads a file the target does not hold
- **THEN** the system stores it and responds with its identifier, media type, size and, for images, its dimensions

#### Scenario: Repeated upload
- **WHEN** a source uploads a file the target already holds
- **THEN** the system responds with the same identifier and stores nothing new

#### Scenario: Existence check
- **WHEN** a source asks whether the target holds an asset with a given identifier
- **THEN** the system answers without the file being transferred

#### Scenario: Disallowed media type
- **WHEN** a source uploads a file whose media type is not among the allowed types
- **THEN** the system responds with status 415 and stores nothing

### Requirement: Publications are complete with respect to assets
The system SHALL reject a publication that refers to a managed asset the target does not hold, and SHALL list the identifiers of all missing assets.

#### Scenario: Image not uploaded
- **WHEN** a source publishes a page with two references to managed assets, one of which the target does not hold
- **THEN** the system rejects the publication and names the missing identifier
- **AND** after the source uploads that asset, the same publication is accepted

### Requirement: Image variants are defined by the template set
The system SHALL take the definitions of image variants from the active template set. Each definition SHALL state a name and a width, and MAY state an aspect ratio and an output format. Content sources SHALL NOT define variants.

#### Scenario: Frontend changes a width
- **GIVEN** published pages with managed images
- **WHEN** a template set is activated in which the variant `teaser-small` has a different width
- **THEN** pages delivered afterwards refer to images of the new width without anything being published again

### Requirement: Crop area and focus point
The system SHALL accept, on a reference to a managed image, a crop area and a focus point given relative to the original. A variant with an aspect ratio SHALL be cut from within the crop area so that the focus point stays visible.

#### Scenario: Editorial crop
- **WHEN** a reference states a crop area covering the left half of the original
- **THEN** every variant produced for that reference shows only content from the left half

#### Scenario: No crop given
- **WHEN** a reference states neither crop area nor focus point
- **THEN** a variant with an aspect ratio is cut around the centre of the original

### Requirement: Delivery of originals and variants
The system SHALL deliver the original of a managed asset and each variant of a managed image under an address that changes when the content, the variant definition or the crop changes, and SHALL allow such responses to be cached without limit.

#### Scenario: Variant requested for the first time
- **WHEN** a client requests a variant that has not been produced yet
- **THEN** the system produces it, delivers it, and keeps it for later requests

#### Scenario: Unknown variant
- **WHEN** a client requests a variant name the active template set does not define
- **THEN** the system responds with status 404

### Requirement: Variants in template data
The system SHALL replace every reference to a managed image in the data handed to a template with an object that holds, for each variant, the address, width and height, together with the properties the reference carried.

#### Scenario: Responsive image
- **GIVEN** variants `small` and `large`
- **WHEN** an item with a managed image is rendered
- **THEN** its template can read the address and dimensions of both variants and the alternative text

### Requirement: Removal of unreferenced assets
The system SHALL remove a managed asset and its variants once no stored content has referred to it for a configured retention period.

#### Scenario: Image replaced on a page
- **GIVEN** an asset referred to by one page
- **WHEN** the page is republished without the reference and the retention period passes
- **THEN** the asset and its variants are no longer stored

#### Scenario: Asset uploaded ahead of publication
- **WHEN** an asset has been uploaded and is not yet referred to
- **THEN** it is kept at least for the retention period
