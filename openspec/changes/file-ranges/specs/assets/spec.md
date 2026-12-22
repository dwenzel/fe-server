## MODIFIED Requirements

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
