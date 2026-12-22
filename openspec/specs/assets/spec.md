# assets Specification

## Purpose

Assets are the files published content refers to. This capability defines how data refers to them, how a source uploads the files the server holds, and how the server delivers and removes them.

## Requirements

### Requirement: References to files
The system SHALL recognise two kinds of reference to a file in published data: an external address, and a managed file referred to by its address on the server, a path of the form `/files/<digest>/<name>` where the digest is the SHA-256 of the file's content in 64 lowercase hexadecimal digits. Templates SHALL receive both kinds unchanged.

#### Scenario: External address
- **WHEN** an item is published with an external address as file reference
- **THEN** the system stores the reference unchanged and templates receive the address as published

#### Scenario: Managed file
- **GIVEN** a file held by the server
- **WHEN** an item is published with the file's address on the server
- **THEN** the system stores the reference and templates receive the address as published

### Requirement: Upload of files
The system SHALL accept the upload of a file by an authenticated source under the digest of its content, SHALL refuse a file whose content does not match the digest, and SHALL store a file once however often it is uploaded.

#### Scenario: First upload
- **WHEN** a source uploads a file the server does not hold, with its digest and media type
- **THEN** the system stores it and responds with status 201, the digest, the media type and the size

#### Scenario: Repeated upload
- **WHEN** a source uploads a file the server already holds
- **THEN** the system responds with status 200 and stores nothing new

#### Scenario: Content does not match the digest
- **WHEN** a source uploads content under a digest that is not the digest of that content
- **THEN** the system responds with status 400 and stores nothing

#### Scenario: Disallowed media type or size
- **WHEN** a source uploads a file whose media type is not among the allowed types, or that is larger than the configured limit
- **THEN** the system responds with status 415 or 413 and stores nothing

### Requirement: Asking for missing files
The system SHALL tell an authenticated source, for a list of digests, which of the files the server does not hold, and SHALL answer for a single digest whether it holds the file, without the file being transferred.

#### Scenario: Several files
- **GIVEN** the server holds one of three files
- **WHEN** a source asks for the three digests
- **THEN** the system answers with the two digests it does not hold

### Requirement: Publications are complete with respect to files
The system SHALL refuse a write of a page, item or shared document whose data or slots refer to a managed file the server does not hold, and SHALL name every missing file.

#### Scenario: Image not uploaded
- **WHEN** a source publishes a page with two managed references, one of which the server does not hold
- **THEN** the system refuses the publication with status 400 and names the missing file
- **AND** after the source uploads that file, the same publication is accepted

#### Scenario: Link in rich text
- **WHEN** a source publishes an item whose rich text links to a managed file the server does not hold
- **THEN** the system refuses the publication with status 400 and names the missing file

### Requirement: Delivery of managed files
The system SHALL deliver a managed file under its address with the media type given at upload, SHALL allow the response to be kept by clients without limit, and SHALL answer 404 for a digest it does not hold. The name after the digest SHALL NOT affect the response. The system SHALL answer a request for one byte range with that part of the file, and a range that begins beyond the end of the file with status 416.

#### Scenario: Image requested
- **GIVEN** a file held by the server
- **WHEN** a client requests `/files/<digest>/photo.jpg`
- **THEN** the system delivers the file with its media type and a header that allows keeping it for a year as immutable

#### Scenario: Unknown file
- **WHEN** a client requests an address whose digest the server does not hold
- **THEN** the system responds with status 404

#### Scenario: Part of a video requested
- **GIVEN** a video of 1000 bytes held by the server
- **WHEN** a client requests its address with `Range: bytes=500-`
- **THEN** the system responds with status 206, `Content-Range: bytes 500-999/1000` and the last 500 bytes

#### Scenario: Range beyond the file
- **GIVEN** a file of 1000 bytes held by the server
- **WHEN** a client requests its address with `Range: bytes=1000-`
- **THEN** the system responds with status 416 and `Content-Range: bytes */1000`

### Requirement: Removal of unreferenced files
The system SHALL remove a managed file once no stored page, item or shared document has referred to it for the configured retention period, counted from its upload or from the last change of a document that referred to it.

#### Scenario: Image replaced on a page
- **GIVEN** a file referred to by one page
- **WHEN** the page is republished without the reference and the retention period passes
- **THEN** the file is no longer stored and its address answers 404

#### Scenario: File uploaded ahead of publication
- **WHEN** a file has been uploaded and is not yet referred to
- **THEN** it is kept at least for the retention period

### Requirement: File settings
The system SHALL read the storage directory, the largest file size, the allowed media types and the retention period from its settings, with defaults, and SHALL refuse to start with an invalid value, naming the setting.

#### Scenario: Invalid retention period
- **WHEN** the server is started with a retention period that is not a positive whole number
- **THEN** it reports the setting and does not start
