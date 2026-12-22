# endpoint-proxy Specification

## Purpose

The endpoint proxy lets browser applications on the server's own host load JSON from configured endpoints of other systems. The server fetches the data, keeps good answers for a while, refreshes them in the background and serves the last good answer when the source fails, passing on nothing of the visitor but the accepted formats and languages.

## Requirements

### Requirement: Forwarding configured endpoints
The system SHALL answer a GET or HEAD request for `/endpoints/<name>` of a configured endpoint by requesting the endpoint's source address, with the request's query string added to the address's own, and returning the source's JSON answer with its status. A name that is not configured SHALL answer 404.

#### Scenario: Job list
- **GIVEN** `ENDPOINTS=jobs=https://cms.example.org/?type=100`
- **WHEN** a browser requests `/endpoints/jobs?category=7`
- **THEN** the server requests `https://cms.example.org/?type=100&category=7` and answers with its JSON

#### Scenario: Unknown endpoint
- **WHEN** a browser requests `/endpoints/unknown`
- **THEN** the server answers 404 without requesting any source

### Requirement: What is passed on
The system SHALL pass on to the source no cookies, no authorization and no request headers other than `Accept` and `Accept-Language`, and SHALL NOT follow redirects of the source. It SHALL return only the content type of the answer, and only answers whose content type is JSON (`application/json` or a type ending in `+json`).

#### Scenario: Cookies stay
- **WHEN** a browser with cookies requests an endpoint
- **THEN** the request to the source carries no cookie

#### Scenario: Not JSON
- **WHEN** the source answers with `text/html`
- **THEN** the server answers 502 and keeps nothing

#### Scenario: Redirect
- **WHEN** the source answers with a redirect
- **THEN** the server answers 502

### Requirement: Kept answers
The system SHALL keep each successful answer (status 200) per endpoint and query string, and SHALL answer the same request from it for the configured lifetime without requesting the source. Answers with other statuses SHALL be returned but not kept.

#### Scenario: Within the lifetime
- **GIVEN** a lifetime of 300 seconds and an answer kept at 10:00:00
- **WHEN** the same address is requested at 10:04:00
- **THEN** the kept answer is returned and the source is not requested

#### Scenario: Other query
- **WHEN** the endpoint is requested with another query string
- **THEN** the source is requested for it

#### Scenario: Not found at the source
- **WHEN** the source answers 404 with JSON
- **THEN** the server answers 404 with that JSON and keeps nothing

### Requirement: Refresh and fallback
After the lifetime, the system SHALL return the kept answer and request the source once in the background, replacing the kept answer when the source succeeds. When the source fails (no answer within the timeout, a status of 500 or above, an answer that is not JSON, or one above the size limit), the system SHALL return the last good answer if it is younger than the stale limit, and otherwise answer 502, or 504 on a timeout.

#### Scenario: Refresh
- **GIVEN** a kept answer older than the lifetime
- **WHEN** two requests for it arrive at the same time
- **THEN** both receive the kept answer, and the source is requested once

#### Scenario: Source down
- **GIVEN** a kept answer from two hours ago and a stale limit of one day
- **WHEN** the source does not answer within the timeout
- **THEN** the server returns the kept answer

#### Scenario: Nothing kept
- **WHEN** the source does not answer within the timeout and no answer is kept
- **THEN** the server answers 504

### Requirement: Endpoint settings
The system SHALL read the endpoints from `ENDPOINTS`, as comma-separated `name=address` pairs, and `ENDPOINT_CACHE_LIFETIME`, `ENDPOINT_STALE_LIMIT`, `ENDPOINT_TIMEOUT` and `ENDPOINT_MAX_SIZE` from the environment at start. Without `ENDPOINTS`, no path under `/endpoints/` is forwarded.

#### Scenario: Two endpoints
- **WHEN** the server starts with `ENDPOINTS=jobs=https://cms.example.org/?type=100,filters=https://cms.example.org/?type=200`
- **THEN** it forwards `/endpoints/jobs` and `/endpoints/filters`

### Requirement: Invalid endpoint settings
The system SHALL refuse to start, naming the setting, when a name has characters other than lowercase letters, digits and hyphens, a name is given twice, an address is not an absolute `http` or `https` address, or a numeric setting is not a positive whole number.

#### Scenario: Invalid address
- **WHEN** the server starts with `ENDPOINTS=jobs=/relative`
- **THEN** it stops and names `ENDPOINTS` and the endpoint `jobs`

#### Scenario: Zero lifetime
- **WHEN** the server starts with `ENDPOINT_CACHE_LIFETIME=0`
- **THEN** it stops and names `ENDPOINT_CACHE_LIFETIME`
