# cross-origin-access Specification

## Purpose

Defines which requests browsers on other origins may make to the server, so that frontend code can read public content while the backend API stays closed to cross-origin use.

## Requirements

### Requirement: Cross-origin public reads
The system SHALL allow cross-origin requests for `GET` and `HEAD` requests to paths outside `/api/v1/backend/`, and SHALL answer their preflight requests accordingly, for the origins configured in `CORS_ORIGINS` (default: any origin). It SHALL NOT allow credentials.

#### Scenario: Public read from another origin
- **GIVEN** the default settings
- **WHEN** a browser on `https://app.example.org` requests a page as JSON with `Origin: https://app.example.org`
- **THEN** the response carries `Access-Control-Allow-Origin: *`

#### Scenario: Preflight of a public read
- **WHEN** an `OPTIONS` request to `/api/v1/query/news` carries `Origin` and `Access-Control-Request-Method: GET`
- **THEN** the system answers with status 204 and allows `GET` and `HEAD`

### Requirement: No cross-origin access to the backend API
Responses to requests under `/api/v1/backend/` SHALL NOT carry CORS headers, whatever the method, the origin or the settings, and a preflight request for such a path SHALL NOT be answered with them.

#### Scenario: Backend request from another origin
- **WHEN** a request to `/api/v1/backend/pages` carries `Origin: https://app.example.org` and the configured key
- **THEN** the response carries no `Access-Control-Allow-Origin` header

#### Scenario: Preflight of a backend request
- **WHEN** an `OPTIONS` request to `/api/v1/backend/pages` carries `Origin` and `Access-Control-Request-Method: POST`
- **THEN** the response carries no `Access-Control-Allow-Origin` and no `Access-Control-Allow-Methods` header

### Requirement: Configured origins
`CORS_ORIGINS` SHALL accept `*`, `off`, or a comma-separated list of origins (scheme, host and optional port, without a path). With a list, the system SHALL allow a public read only from a listed origin, give that origin in `Access-Control-Allow-Origin` and send `Vary: Origin`. With `off`, no response SHALL carry CORS headers. Any other value SHALL prevent the start with a message that names the setting.

#### Scenario: Listed origin
- **GIVEN** `CORS_ORIGINS=https://www.example.org,https://app.example.org`
- **WHEN** a public read carries `Origin: https://app.example.org`
- **THEN** the response carries `Access-Control-Allow-Origin: https://app.example.org` and `Vary: Origin`

#### Scenario: Origin not listed
- **GIVEN** `CORS_ORIGINS=https://www.example.org`
- **WHEN** a public read carries `Origin: https://other.example.com`
- **THEN** the response is delivered without `Access-Control-Allow-Origin`

#### Scenario: Turned off
- **GIVEN** `CORS_ORIGINS=off`
- **WHEN** a public read carries an `Origin` header
- **THEN** the response carries no CORS headers

#### Scenario: Invalid value
- **WHEN** the server is started with `CORS_ORIGINS=https://www.example.org/path`
- **THEN** it does not start and names `CORS_ORIGINS`
