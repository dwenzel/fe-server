# record-pages Specification

## Purpose

Record pages give each record of a configured endpoint, such as a job ad, an address of its own below a page, so that the page renders with that record and unknown records answer 404.

## Requirements

### Requirement: Record pages declared by the template set
The manifest of a set MAY declare record pages under `records`, keyed by page type. Each declaration SHALL name the configured endpoint (`endpoint`) and the field of a record that holds its key (`key`). It MAY name the place of the list of records in the endpoint's answer as a dot path (`list`; without it, the answer itself is the list) and a fixed query string sent to the endpoint (`query`).

#### Scenario: Job ads
- **GIVEN** a manifest with `records: { job-detail: { endpoint: jobs, list: data, key: id } }` and `ENDPOINTS=jobs=https://cms.example.org/?type=100`
- **WHEN** the set is activated
- **THEN** the records of pages of the type `job-detail` are the entries of `data` in the answer of `jobs`, identified by their `id`

### Requirement: Form of a record address
A declaration MAY name a fixed address segment between the page and the record part (`segment`) and how the key is taken from the record part (`match`): `whole`, the whole part; `last`, the text after the last separator; `first`, the text before the first separator. The system SHALL take the key in the declared way; the default of `match` is `whole`, the separator (`separator`) defaults to `-`.

#### Scenario: Name and key
- **GIVEN** a declaration with `segment: job` and `match: last`
- **WHEN** a visitor requests `<page address>/job/energy-consultant-48229445`
- **THEN** the key `48229445` is looked up

#### Scenario: Key only
- **GIVEN** a declaration without `segment` and `match`
- **WHEN** a visitor requests `<page address>/48229445`
- **THEN** the key `48229445` is looked up

### Requirement: Addresses of records
The system SHALL resolve an address whose leading segments match a page of a declared type, followed by the declared segment, if any, and exactly one further segment (the record part), to that page and the record whose key field equals the key taken from the record part. The key SHALL be compared as text. The page at its own address SHALL be delivered as without the declaration.

#### Scenario: Known record
- **GIVEN** a page of the type `job-detail` at `/careers/ad`, declared with `segment: job` and `match: last`, and an endpoint answer whose list holds a record with `id` `48229445`
- **WHEN** a visitor requests `/careers/ad/job/energy-consultant-48229445`
- **THEN** the system answers 200 with the page `/careers/ad`, rendered with that record

#### Scenario: Any name with a known key
- **WHEN** a visitor requests `/careers/ad/job/other-name-48229445`
- **THEN** the system answers 200 with the same record

#### Scenario: The page itself
- **WHEN** a visitor requests `/careers/ad`
- **THEN** the page is delivered as before, without a record

### Requirement: Addresses that name no record
The system SHALL answer 404, with the record page as the context of the error answer, when the key matches no record, when the record part yields no key in the declared form, when the declared segment is missing or different, when segments follow the record part, or when the record part is longer than 200 characters or holds characters other than letters, digits, `-`, `_` and `.`. For a record part that breaks these limits or yields no key, the system SHALL NOT ask the endpoint.

#### Scenario: Unknown key
- **WHEN** a visitor requests `/careers/ad/job/energy-consultant-1`
- **THEN** the system answers 404 with the error page in the context of `/careers/ad`

#### Scenario: No key in the part
- **GIVEN** a declaration with `match: last`
- **WHEN** a visitor requests `/careers/ad/job/consultant`
- **THEN** the system answers 404 without asking the endpoint

#### Scenario: Wrong segment
- **WHEN** a visitor requests `/careers/ad/position/energy-consultant-48229445`
- **THEN** the system answers 404

#### Scenario: Deeper address
- **WHEN** a visitor requests `/careers/ad/job/energy-consultant-48229445/apply`
- **THEN** the system answers 404

#### Scenario: Characters outside the limits
- **WHEN** a visitor requests a record part holding `%20` or `;`
- **THEN** the system answers 404 without asking the endpoint

### Requirement: Records come from the endpoint's kept answer
The system SHALL look a record up in the answer of the declared endpoint for the declared query string, as the endpoint proxy keeps, refreshes and falls back on it. It SHALL pass on nothing of the visitor but the accepted languages.

#### Scenario: Shared with the application
- **GIVEN** the application on the page has just loaded `/endpoints/jobs`
- **WHEN** a visitor requests a record address within the endpoint lifetime
- **THEN** the record is taken from the kept answer and the source is not asked

#### Scenario: Source down, answer kept
- **GIVEN** a kept answer older than the endpoint lifetime and younger than the stale limit
- **WHEN** the source does not answer
- **THEN** the record address is answered from the kept answer

### Requirement: No usable endpoint answer
When no usable answer of the endpoint is available, the system SHALL answer a record address with 502, or with 504 when the source did not answer in time, as an error answer in the context of the record page. An answer whose declared list is missing or is not a list SHALL count as not usable and SHALL be logged.

#### Scenario: Source down, nothing kept
- **WHEN** the source does not answer within the timeout and nothing is kept
- **THEN** the record address answers 504

#### Scenario: Unexpected answer
- **GIVEN** a declaration with `list: data` and an endpoint answer without `data`
- **WHEN** a visitor requests a record address
- **THEN** the system answers 502 and logs the endpoint and the missing list

### Requirement: Data available to templates of a record page
When a record page is rendered for a record, its shell, page templates and item templates SHALL receive the record as `record`: the record's fields as the endpoint gives them, together with `key`, the key taken from the address. At the page's own address, `record` SHALL be absent. JSON delivery of a record address SHALL return the page with the record under `record`.

#### Scenario: Title and key
- **GIVEN** a record with `title` `Energy consultant`
- **WHEN** the record address is rendered
- **THEN** the shell can write `{{record.title}}` into the document title and a template can write `{{record.key}}` into an attribute

#### Scenario: JSON
- **WHEN** a client requests a record address as JSON
- **THEN** the answer is the page's JSON with the record's fields under `record`

### Requirement: Caching of record addresses
With the page cache on, the system SHALL keep the answer of a record address per address, clear it with every write that clears its page, and let it expire no later than the endpoint answer it was rendered from would. An answer rendered from a kept answer past the endpoint lifetime SHALL NOT be kept. The lifetime sent to browsers for a record address SHALL be no longer than the remaining lifetime of that endpoint answer. Error answers of record addresses SHALL NOT be kept.

#### Scenario: Second request
- **GIVEN** the page cache is on and the endpoint answer was fetched 60 seconds ago with an endpoint lifetime of 300 seconds
- **WHEN** a visitor requests the same record address twice
- **THEN** the second answer carries `X-Cache: HIT`, and the entry expires 240 seconds after the first request at the latest

#### Scenario: Write to the page
- **WHEN** the record page is republished
- **THEN** the next request for a record address renders it again

#### Scenario: Stale endpoint answer
- **GIVEN** the endpoint answer is older than the endpoint lifetime
- **WHEN** a visitor requests a record address
- **THEN** the answer carries `X-Cache: MISS` and is not kept
