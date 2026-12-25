# security-headers Specification

## Purpose

Defines the HTTP headers the server sends so that browsers limit what delivered pages and other responses can be used for, and how operators adjust or hand them to a reverse proxy.

## Requirements

### Requirement: No framework banner
The system SHALL NOT send an `X-Powered-By` header, whatever the settings.

#### Scenario: Page response
- **WHEN** a client requests a delivered page
- **THEN** the response carries no `X-Powered-By` header

### Requirement: Default security headers
With `SECURITY_HEADERS` not set to `off`, every response SHALL carry `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin` and, unless `FRAME_OPTIONS=off`, `X-Frame-Options` with the value of `FRAME_OPTIONS` (default `SAMEORIGIN`). A header that the route has already set SHALL be kept.

#### Scenario: Delivered page
- **GIVEN** the default settings
- **WHEN** a client requests a delivered page
- **THEN** the response carries `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin` and `X-Frame-Options: SAMEORIGIN`

#### Scenario: API response
- **GIVEN** the default settings
- **WHEN** a client requests the version endpoint
- **THEN** the response carries the same three headers

#### Scenario: Framing allowed
- **GIVEN** `FRAME_OPTIONS=off`
- **WHEN** a client requests a delivered page
- **THEN** the response carries no `X-Frame-Options` header and the other two headers

#### Scenario: Uploaded SVG keeps its own headers
- **WHEN** a client requests an uploaded SVG file
- **THEN** its `Content-Security-Policy` is the one the file delivery sets, and it carries `X-Content-Type-Options: nosniff`

### Requirement: Strict transport security
With `HSTS_MAX_AGE` set to a whole number of seconds greater than 0, and `SECURITY_HEADERS` not `off`, every response SHALL carry `Strict-Transport-Security: max-age=<seconds>`. Without it, the header SHALL NOT be sent.

#### Scenario: Configured
- **GIVEN** `HSTS_MAX_AGE=31536000`
- **WHEN** a client requests a delivered page
- **THEN** the response carries `Strict-Transport-Security: max-age=31536000`

#### Scenario: Not configured
- **GIVEN** the default settings
- **WHEN** a client requests a delivered page
- **THEN** the response carries no `Strict-Transport-Security` header

### Requirement: Headers left to a proxy
With `SECURITY_HEADERS=off`, the system SHALL send none of the headers of this capability except that it still sends no `X-Powered-By`. Invalid values of `SECURITY_HEADERS`, `FRAME_OPTIONS` or `HSTS_MAX_AGE` SHALL prevent the start with a message that names the setting.

#### Scenario: Off
- **GIVEN** `SECURITY_HEADERS=off` and `HSTS_MAX_AGE=31536000`
- **WHEN** a client requests a delivered page
- **THEN** the response carries none of `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, `Strict-Transport-Security`, `X-Powered-By`

#### Scenario: Invalid frame option
- **WHEN** the server is started with `FRAME_OPTIONS=ALLOW-FROM https://cms.example.org`
- **THEN** it does not start and names `FRAME_OPTIONS`
