# content-security-policy Specification

## Purpose

Defines the Content Security Policy the server sends: the policy a template set declares, completed per page with hashes of its inline scripts, the mode and report target the operator chooses, and the fixed policies of managed files.

## Requirements

### Requirement: Policy of pages from the set
When the active set declares a policy and the policy is not turned off, the system SHALL send it with every HTML document rendered from the set, error pages included, built from the set's directives and sources. Without a policy in the manifest, the system SHALL send no policy with pages. JSON answers SHALL carry no page policy.

#### Scenario: Page with the set's policy
- **GIVEN** a set whose manifest declares `script-src 'self'` and `frame-src https://video.example.org`
- **WHEN** a page is requested as HTML
- **THEN** the answer carries a policy with those directives

#### Scenario: Set without a policy
- **WHEN** a page of a set without `contentSecurityPolicy` is requested
- **THEN** the answer carries no Content Security Policy header

#### Scenario: Error page
- **WHEN** an unknown address is requested as HTML from a set with a policy
- **THEN** the 404 answer carries the policy

### Requirement: Inline scripts allowed by their hash
For every inline script of a rendered page, the system SHALL add the SHA-256 hash of its content to the `script-src` directive of that page's policy, creating `script-src` from the set's `default-src` sources when the set does not declare it. Scripts loaded by address SHALL NOT be hashed. A page whose inline scripts change SHALL carry the hashes of its new scripts.

#### Scenario: Inline script of a template
- **GIVEN** a set with a policy whose shell contains an inline script
- **WHEN** a page is rendered
- **THEN** `script-src` holds the hash of that script, in the form `'sha256-<base64>'`

#### Scenario: Script with page data
- **GIVEN** a template that writes a value of the page into an inline script
- **WHEN** two pages with different values are rendered
- **THEN** each page's policy holds the hash of its own script

#### Scenario: No inline script
- **WHEN** a page without inline scripts is rendered
- **THEN** `script-src` holds the set's sources only

### Requirement: Policy of cached pages
A page delivered from the page cache SHALL carry the same policy as when it was rendered, without being parsed again.

#### Scenario: Cached page
- **GIVEN** a page that was rendered and kept in the page cache
- **WHEN** it is requested again and delivered from the cache, also as a compressed copy
- **THEN** the answer carries the policy with the same hashes

### Requirement: Mode of the policy
The setting `CONTENT_SECURITY_POLICY` SHALL take `off`, `report-only` or `enforce`, with `report-only` as default. With `report-only` the system SHALL send the policy as `Content-Security-Policy-Report-Only`, with `enforce` as `Content-Security-Policy`, and with `off` no policy at all. With `CSP_REPORT_URI` set, the policy SHALL name that address as the target of reports. The system SHALL not start with another value and SHALL name the setting.

#### Scenario: Default
- **WHEN** the server runs without `CONTENT_SECURITY_POLICY` and a page of a set with a policy is requested
- **THEN** the answer carries `Content-Security-Policy-Report-Only` and no `Content-Security-Policy`

#### Scenario: Enforced
- **WHEN** the server runs with `CONTENT_SECURITY_POLICY=enforce`
- **THEN** the answer carries `Content-Security-Policy`

#### Scenario: Report target
- **WHEN** the server runs with `CSP_REPORT_URI=https://reports.example.org/csp`
- **THEN** the policy names that address for reports

#### Scenario: Invalid value
- **WHEN** the server is started with `CONTENT_SECURITY_POLICY=strict`
- **THEN** it does not start, names the setting and exits with status 1

### Requirement: Policy of managed files
The system SHALL deliver managed SVG files with the enforced policy `default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox`, whatever the mode and the set. Unless the policy is turned off, it SHALL deliver other managed files with the policy `default-src 'none'; style-src 'unsafe-inline'; sandbox`, in the mode the setting chooses and with the report target.

#### Scenario: Uploaded SVG
- **WHEN** a client requests a managed SVG file, with any value of `CONTENT_SECURITY_POLICY`
- **THEN** the answer carries `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox`

#### Scenario: Other uploaded file
- **WHEN** a client requests a managed PNG file with the default setting
- **THEN** the answer carries `Content-Security-Policy-Report-Only: default-src 'none'; style-src 'unsafe-inline'; sandbox`

#### Scenario: Policy turned off
- **WHEN** a client requests a managed PNG file with `CONTENT_SECURITY_POLICY=off`
- **THEN** the answer carries no Content Security Policy header
