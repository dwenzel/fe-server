# response-compression Specification

## Purpose

Responses of text-based types are sent compressed with brotli or gzip to clients that accept it, so that pages and their assets load faster. Byte ranges and types that are already compressed stay as they are, and compression can be switched off for deployments where a reverse proxy compresses.

## Requirements

### Requirement: Compressible responses are compressed
The system SHALL compress a response when all of the following hold:
- its content type is compressible (HTML, CSS, JavaScript, JSON, SVG, plain text and other text-based types);
- its body is at least as large as the configured threshold;
- the request accepts brotli or gzip.

It SHALL use brotli when the client accepts it, and gzip otherwise. It SHALL state the encoding in `Content-Encoding` and add `Accept-Encoding` to `Vary`. Decompressed, the body SHALL equal the uncompressed response.

#### Scenario: Browser accepting brotli
- **WHEN** a client requests a page with `Accept-Encoding: gzip, deflate, br`
- **THEN** the response carries `Content-Encoding: br` and `Vary` includes `Accept-Encoding`
- **AND** the decompressed body equals the page sent without compression

#### Scenario: Client accepting only gzip
- **WHEN** a client requests a stylesheet of the template set with `Accept-Encoding: gzip`
- **THEN** the response carries `Content-Encoding: gzip`

#### Scenario: Client accepting no encoding
- **WHEN** a client requests a page without `Accept-Encoding`, or with `Accept-Encoding: identity`
- **THEN** the response is not compressed and carries no `Content-Encoding`

#### Scenario: Small response
- **GIVEN** the threshold is 1024 bytes
- **WHEN** a client accepting gzip requests a JSON response of 300 bytes
- **THEN** the response is not compressed

### Requirement: What is never compressed
The system SHALL NOT compress:
- responses whose content type is already compressed, such as JPEG, PNG, WebP, PDF, video or archives;
- partial responses to byte-range requests (status 206);
- responses that already carry a `Content-Encoding`.

Range requests for files SHALL behave as without compression.

#### Scenario: Image
- **WHEN** a client accepting gzip and brotli requests a JPEG file
- **THEN** the response carries no `Content-Encoding` and the bytes are those of the file

#### Scenario: Byte range
- **WHEN** a client accepting gzip requests `Range: bytes=0-99` of a file
- **THEN** the response has status 206 with the first 100 bytes of the file, uncompressed, and a matching `Content-Range`

### Requirement: Compression can be switched off
The system SHALL compress by default and send every response uncompressed when `COMPRESSION` is `off`, so that a reverse proxy in front of the server can compress.

#### Scenario: Off behind a reverse proxy
- **GIVEN** `COMPRESSION=off`
- **WHEN** a client accepting brotli requests a page
- **THEN** the response carries no `Content-Encoding`

### Requirement: Compression settings
The system SHALL read at start:
- `COMPRESSION`: `on` or `off`, default `on`;
- `COMPRESSION_THRESHOLD`: bytes, a whole number of 0 or more, default 1024;
- `COMPRESSION_LEVEL`: gzip level 1 to 9, default 6.

It SHALL refuse to start with an invalid value and name the setting.

#### Scenario: Invalid level
- **WHEN** the server starts with `COMPRESSION_LEVEL=12`
- **THEN** it stops and names `COMPRESSION_LEVEL` and the allowed range
